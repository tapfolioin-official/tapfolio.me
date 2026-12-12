import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import prisma from '@/lib/db';
import { AdminModuleId } from '@/lib/admin-auth';
import { DEFAULT_AI_PROVIDER_CONFIG, AiProviderConfig } from '@/lib/intelligence/types';
import { runIntelligenceTurn, redactSensitiveText } from '@/lib/intelligence/agent';
import { hasModulePermission, isProhibitedTool, toOpenAiToolSchemas } from '@/lib/intelligence/tools/registry';
import { findRegisteredTool, TAPFOLIO_TOOLS } from '@/lib/intelligence/tools/handlers';
import { ensureSeededKnowledge, searchKnowledgeBase } from '@/lib/intelligence/rag/knowledge-base';
import { recommendModelsForHardware } from '@/lib/intelligence/providers/ollama';
import {
  inspectHuggingFaceModelFiles,
  searchHuggingFaceModels,
  validateHuggingFaceToken,
} from '@/lib/intelligence/providers/huggingface';
import { assertLoopbackUrl } from '@/lib/intelligence/security-guards';
import { requireAdmin } from '../server';

const PrepareSchema = z.object({
  conversationId: z.string().uuid().optional().nullable(),
  message: z.string().min(1).max(4000),
  provider: z.string().optional().default('ollama'),
  model: z.string().optional().default('qwen2.5:3b'),
  source: z.enum(['WEB_ADMIN', 'DESKTOP_TAURI']).optional().default('WEB_ADMIN'),
});

const HybridToolCallSchema = z.object({
  conversationId: z.string().uuid().optional().nullable(),
  toolName: z.string().min(1).max(120),
  arguments: z.record(z.string(), z.any()).optional().default({}),
  source: z.enum(['WEB_ADMIN', 'DESKTOP_TAURI']).optional().default('WEB_ADMIN'),
});

const SaveMessageSchema = z.object({
  conversationId: z.string().uuid(),
  content: z.string().min(1).max(16000),
  provider: z.string().optional().default('ollama'),
  model: z.string().optional().default('qwen2.5:3b'),
  structuredData: z.any().optional().nullable(),
  toolCalls: z.any().optional().nullable(),
  approvalStatus: z.enum(['NONE', 'PENDING']).optional().default('NONE'),
});

const ExecuteSchema = z.object({
  auditId: z.string().uuid(),
  decision: z.enum(['APPROVE', 'REJECT']),
});

const ChatRequestSchema = z.object({
  conversationId: z.string().uuid().optional().nullable(),
  message: z.string().min(1).max(4000),
  source: z.enum(['WEB_ADMIN', 'DESKTOP_TAURI']).optional().default('WEB_ADMIN'),
  config: z
    .object({
      primaryProvider: z.enum(['ollama', 'groq', 'huggingface', 'local-gguf', 'openai-compatible']).optional(),
      defaultModel: z.string().min(1).max(160).optional(),
      backupProvider: z.enum(['ollama', 'groq', 'huggingface', 'local-gguf', 'openai-compatible']).nullable().optional(),
      backupModel: z.string().nullable().optional(),
      localOnlyMode: z.boolean().optional(),
      temperature: z.number().min(0).max(1.5).optional(),
      maxTokens: z.number().int().min(128).max(16384).optional(),
      contextSize: z.number().int().min(1024).max(131072).optional(),
      toolCallingEnabled: z.boolean().optional(),
      ollamaEndpoint: z.string().url().optional(),
      localGgufEndpoint: z.string().url().optional(),
      hfToken: z.string().optional(),
      openaiBaseUrl: z.string().optional(),
      openaiApiKey: z.string().optional(),
    })
    .optional(),
});

const KnowledgeCreateSchema = z.object({
  category: z.enum(['PLATFORM_DOCS', 'BUSINESS_RULES', 'ADMIN_PREFERENCE', 'OPERATIONAL_NOTE']),
  title: z.string().min(3).max(160),
  content: z.string().min(10).max(8000),
  tags: z.array(z.string()).optional().default([]),
});

const ProviderActionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('hf_validate'), token: z.string().min(1) }),
  z.object({
    action: z.literal('hf_search'),
    query: z.string().max(150).optional().default('qwen2.5 instruct gguf'),
    ggufOnly: z.boolean().optional().default(true),
    limit: z.number().int().min(1).max(20).optional().default(10),
    token: z.string().optional(),
  }),
  z.object({
    action: z.literal('hf_inspect'),
    repoId: z.string().min(3).max(160),
    token: z.string().optional(),
  }),
]);

const AutomationActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('create'),
    name: z.string().min(3).max(120),
    description: z.string().min(5).max(400),
    triggerType: z.enum(['CRON', 'EVENT', 'MANUAL']).default('MANUAL'),
    scheduleExpr: z.string().nullable().optional(),
    actionTool: z.string().min(2),
    actionParams: z.record(z.string(), z.any()).optional().default({}),
  }),
  z.object({ action: z.literal('toggle'), ruleId: z.string().uuid(), enabled: z.boolean() }),
  z.object({ action: z.literal('run'), ruleId: z.string().uuid() }),
]);

export async function registerIntelligenceRoutes(app: FastifyInstance) {
  // 1. Status (Render never probes its own localhost for user's Ollama)
  app.get('/api/admin/intelligence/status', async (request, reply) => {
    const admin = await requireAdmin(request, reply, 'overview');
    if (!admin) return;

    let dbConnected = false;
    let dbLatencyMs = 0;
    try {
      const start = Date.now();
      await prisma.$queryRaw`SELECT 1`;
      dbLatencyMs = Date.now() - start;
      dbConnected = true;
    } catch {
      dbConnected = false;
    }

    return reply.send({
      connected: true,
      serverTime: new Date().toISOString(),
      backend: { online: true, runtime: 'render' },
      database: { connected: dbConnected, latencyMs: dbLatencyMs },
      admin: {
        authenticated: true,
        email: admin.email,
        role: admin.role,
        isSuperAdmin: admin.isSuperAdmin,
        permissions: admin.permissions,
      },
      localOllamaHint: 'browser_direct',
      cloudInference: {
        available: true,
        localOnlyDefault: true,
        groqConfigured: Boolean(process.env.GROQ_API_KEY?.trim()),
      },
      ollama: null,
    });
  });

  // 2. Hybrid Prepare
  app.post(
    '/api/admin/intelligence/hybrid/prepare',
    { config: { rateLimit: { max: 25, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const admin = await requireAdmin(request, reply, 'overview');
      if (!admin) return;

      const parsed = PrepareSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Invalid prepare payload.', details: parsed.error.flatten() });
      }

      const { conversationId, message, provider, model, source } = parsed.data;
      let convId = conversationId || null;
      if (convId) {
        const existing = await prisma.aiConversation.findUnique({ where: { id: convId } });
        if (!existing || (existing.adminEmail !== admin.email && !admin.isSuperAdmin)) {
          convId = null;
        }
      }

      if (!convId) {
        const conv = await prisma.aiConversation.create({
          data: {
            adminEmail: admin.email,
            title: message.slice(0, 64),
            provider,
            model,
            source,
          },
        });
        convId = conv.id;
      }

      const previousMessages = await prisma.aiMessage.findMany({
        where: { conversationId: convId },
        orderBy: { createdAt: 'asc' },
        take: 12,
      });

      await prisma.aiMessage.create({
        data: { conversationId: convId, role: 'user', content: message, provider, model },
      });

      await ensureSeededKnowledge(admin.email);
      const ragDocs = await searchKnowledgeBase(message, 3);
      const ragContext = ragDocs.map((d) => `[${d.category}] ${d.title}: ${d.content}`).join('\n');

      const systemPrompt = `You are Tapfolio Intelligence, the authorized AI operations assistant for Tapfolio administrators.
Actor: ${admin.email} (Role: ${admin.role}, SuperAdmin: ${admin.isSuperAdmin}).
Rules:
1. NEVER fabricate user counts, revenue, tickets, security events, or database records. Always call the provided tools.
2. Distinguish clearly between retrieved PostgreSQL facts and recommendations.
3. Never reveal secrets, JWTs, database URLs, or credentials.
4. For state-changing operations (Level 2/3), call the tool so the server can present an explicit approval preview.

Verified Platform Knowledge:
${ragContext}`;

      const history = previousMessages
        .filter((m) => m.role === 'user' || m.role === 'assistant')
        .map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content }));

      return reply.send({
        conversationId: convId,
        systemPrompt,
        history,
        tools: toOpenAiToolSchemas(TAPFOLIO_TOOLS, admin),
      });
    }
  );

  // 3. Hybrid Tool-Call
  app.post('/api/admin/intelligence/hybrid/tool-call', async (request, reply) => {
    const admin = await requireAdmin(request, reply, 'overview');
    if (!admin) return;

    const parsed = HybridToolCallSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid tool-call payload.', details: parsed.error.flatten() });
    }

    const { toolName, arguments: rawArgs, source } = parsed.data;
    if (isProhibitedTool(toolName)) {
      await prisma.aiToolAuditLog.create({
        data: {
          actorEmail: admin.email,
          actorRole: String(admin.role),
          toolName,
          approvalLevel: 4,
          inputParams: rawArgs as any,
          approvalStatus: 'BLOCKED',
          success: false,
          errorMessage: 'Prohibited Level 4 operation blocked by security policy.',
          source,
        },
      });
      return reply.code(403).send({ status: 'BLOCKED', error: 'BLOCKED_LEVEL_4_OPERATION' });
    }

    const tool = findRegisteredTool(toolName);
    if (!tool) {
      return reply.code(404).send({ status: 'ERROR', error: `Unknown tool: ${toolName}` });
    }

    if (!hasModulePermission(admin, tool.requiredModule, tool.requiresSuperAdmin)) {
      await prisma.aiToolAuditLog.create({
        data: {
          actorEmail: admin.email,
          actorRole: String(admin.role),
          toolName: tool.name,
          approvalLevel: tool.approvalLevel,
          inputParams: rawArgs as any,
          approvalStatus: 'BLOCKED',
          success: false,
          errorMessage: `Missing module permission: ${tool.requiredModule}`,
          source,
        },
      });
      return reply.code(403).send({ status: 'FORBIDDEN', error: `Forbidden: lacks ${tool.requiredModule} permission.` });
    }

    const validatedArgs = tool.schema.safeParse(rawArgs);
    if (!validatedArgs.success) {
      return reply.code(400).send({ status: 'INVALID_PARAMS', error: 'Invalid tool parameters', details: validatedArgs.error.flatten() });
    }

    if (tool.approvalLevel >= 2 && !tool.readOnly) {
      const previewSummary = tool.buildPreview
        ? await tool.buildPreview(validatedArgs.data, admin)
        : `Execute ${tool.name} with parameters ${JSON.stringify(validatedArgs.data)}`;

      const auditRecord = await prisma.aiToolAuditLog.create({
        data: {
          actorEmail: admin.email,
          actorRole: String(admin.role),
          toolName: tool.name,
          approvalLevel: tool.approvalLevel,
          inputParams: validatedArgs.data as any,
          previewSummary,
          approvalStatus: 'PENDING',
          success: true,
          source,
        },
      });

      return reply.send({
        status: 'PENDING_APPROVAL',
        pendingApproval: {
          auditId: auditRecord.id,
          toolName: tool.name,
          approvalLevel: tool.approvalLevel,
          requiredModule: tool.requiredModule,
          previewSummary,
          params: validatedArgs.data,
        },
      });
    }

    const out = await tool.execute(validatedArgs.data, admin);
    await prisma.aiToolAuditLog.create({
      data: {
        actorEmail: admin.email,
        actorRole: String(admin.role),
        toolName: tool.name,
        approvalLevel: tool.approvalLevel,
        inputParams: validatedArgs.data as any,
        approvalStatus: 'AUTO_READ',
        executionResult: { summary: out.summary } as any,
        success: out.success,
        errorMessage: out.error,
        source,
      },
    });

    return reply.send({
      status: 'EXECUTED',
      summary: redactSensitiveText(out.summary),
      data: out.data,
      structuredData: out.structured || null,
    });
  });

  // 4. Hybrid Save Message
  app.post('/api/admin/intelligence/hybrid/save-message', async (request, reply) => {
    const admin = await requireAdmin(request, reply, 'overview');
    if (!admin) return;

    const parsed = SaveMessageSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid message payload.' });
    }

    const conv = await prisma.aiConversation.findUnique({ where: { id: parsed.data.conversationId } });
    if (!conv || (conv.adminEmail !== admin.email && !admin.isSuperAdmin)) {
      return reply.code(404).send({ error: 'Conversation not found or forbidden.' });
    }

    const msg = await prisma.aiMessage.create({
      data: {
        conversationId: conv.id,
        role: 'assistant',
        content: redactSensitiveText(parsed.data.content),
        structuredData: (parsed.data.structuredData || null) as any,
        toolCalls: (parsed.data.toolCalls || null) as any,
        approvalStatus: parsed.data.approvalStatus,
        provider: parsed.data.provider,
        model: parsed.data.model,
      },
    });

    await prisma.aiConversation.update({
      where: { id: conv.id },
      data: { updatedAt: new Date(), provider: parsed.data.provider, model: parsed.data.model },
    });

    return reply.send({ messageId: msg.id });
  });

  // 5. Server-side Chat (for explicit cloud providers or deterministic PostgreSQL fallback)
  app.post(
    '/api/admin/intelligence/chat',
    { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const admin = await requireAdmin(request, reply, 'overview');
      if (!admin) return;

      const parsed = ChatRequestSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Invalid chat request payload.', details: parsed.error.flatten() });
      }

      const { conversationId, message, source, config: clientConfig } = parsed.data;
      const mergedConfig: AiProviderConfig = { ...DEFAULT_AI_PROVIDER_CONFIG, ...(clientConfig || {}) };

      try {
        mergedConfig.ollamaEndpoint = assertLoopbackUrl(mergedConfig.ollamaEndpoint, 'Ollama endpoint');
        if (mergedConfig.localGgufEndpoint) {
          mergedConfig.localGgufEndpoint = assertLoopbackUrl(mergedConfig.localGgufEndpoint, 'Local GGUF endpoint');
        }
      } catch (ssrfErr: any) {
        return reply.code(400).send({ error: ssrfErr?.message || 'Invalid local endpoint.', code: 'SSRF_BLOCKED' });
      }

      let convId = conversationId || null;
      if (convId) {
        const existing = await prisma.aiConversation.findUnique({ where: { id: convId } });
        if (!existing || (existing.adminEmail !== admin.email && !admin.isSuperAdmin)) {
          convId = null;
        }
      }

      if (!convId) {
        const conv = await prisma.aiConversation.create({
          data: {
            adminEmail: admin.email,
            title: message.slice(0, 64),
            provider: mergedConfig.primaryProvider,
            model: mergedConfig.defaultModel,
            source,
          },
        });
        convId = conv.id;
      }

      const previousMessages = await prisma.aiMessage.findMany({
        where: { conversationId: convId },
        orderBy: { createdAt: 'asc' },
        take: 16,
      });

      await prisma.aiMessage.create({
        data: {
          conversationId: convId,
          role: 'user',
          content: message,
          provider: mergedConfig.primaryProvider,
          model: mergedConfig.defaultModel,
        },
      });

      const history = previousMessages
        .filter((m) => m.role === 'user' || m.role === 'assistant')
        .map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content }));

      try {
        const result = await runIntelligenceTurn({ admin, config: mergedConfig, userMessage: message, history, source });
        const assistantMsg = await prisma.aiMessage.create({
          data: {
            conversationId: convId,
            role: 'assistant',
            content: result.reply,
            structuredData: (result.structuredData || null) as any,
            toolCalls: (result.pendingApproval ? [result.pendingApproval] : result.toolsExecuted) as any,
            approvalStatus: result.pendingApproval ? 'PENDING' : 'NONE',
            provider: result.providerUsed,
            model: result.modelUsed,
          },
        });
        await prisma.aiConversation.update({
          where: { id: convId },
          data: { updatedAt: new Date(), provider: result.providerUsed, model: result.modelUsed },
        });
        return reply.send({
          conversationId: convId,
          messageId: assistantMsg.id,
          reply: result.reply,
          providerUsed: result.providerUsed,
          modelUsed: result.modelUsed,
          structuredData: result.structuredData || null,
          pendingApproval: result.pendingApproval || null,
          toolsExecuted: result.toolsExecuted,
          usedFallbackDataEngine: Boolean(result.usedFallbackDataEngine),
        });
      } catch (err: any) {
        return reply.code(502).send({
          conversationId: convId,
          error: err?.message || 'AI provider failed.',
          code: String(err?.message || '').includes('LOCAL_ONLY_PRIVACY_BLOCK') ? 'LOCAL_ONLY_PRIVACY_BLOCK' : 'AI_PROVIDER_ERROR',
        });
      }
    }
  );

  // 6. Tools Execute & Audit Log
  app.get('/api/admin/intelligence/tools/execute', async (request, reply) => {
    const admin = await requireAdmin(request, reply, 'security');
    if (!admin) return;
    const logs = await prisma.aiToolAuditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 50 });
    return reply.send({ logs });
  });

  app.post('/api/admin/intelligence/tools/execute', async (request, reply) => {
    const admin = await requireAdmin(request, reply, 'overview');
    if (!admin) return;

    const parsed = ExecuteSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid approval payload.' });

    const { auditId, decision } = parsed.data;
    const record = await prisma.aiToolAuditLog.findUnique({ where: { id: auditId } });
    if (!record) return reply.code(404).send({ error: 'Pending tool audit record not found.' });
    if (record.actorEmail !== admin.email && !admin.isSuperAdmin) {
      return reply.code(403).send({ error: 'Forbidden: Only the initiating administrator or a Super Admin may approve or reject this action.' });
    }
    if (record.approvalStatus !== 'PENDING') {
      return reply.code(409).send({ error: `Tool execution already finalized with status: ${record.approvalStatus}` });
    }

    if (decision === 'REJECT') {
      const lock = await prisma.aiToolAuditLog.updateMany({
        where: { id: auditId, approvalStatus: 'PENDING' },
        data: { approvalStatus: 'REJECTED', executionResult: { rejectedBy: admin.email, rejectedAt: new Date().toISOString() } as any },
      });
      if (lock.count === 0) return reply.code(409).send({ error: 'Tool execution already finalized concurrently.' });
      const updated = await prisma.aiToolAuditLog.findUnique({ where: { id: auditId } });
      return reply.send({ success: true, status: 'REJECTED', record: updated });
    }

    const tool = findRegisteredTool(record.toolName);
    if (!tool || tool.approvalLevel >= 4) return reply.code(403).send({ error: 'Tool is prohibited or unavailable.' });
    if (!hasModulePermission(admin, tool.requiredModule, tool.requiresSuperAdmin)) {
      return reply.code(403).send({ error: `Forbidden: Administrator lacks permission for module "${tool.requiredModule}".` });
    }
    const validatedParams = tool.schema.safeParse(record.inputParams);
    if (!validatedParams.success) return reply.code(400).send({ error: 'Stored parameters failed validation.' });

    const lock = await prisma.aiToolAuditLog.updateMany({
      where: { id: auditId, approvalStatus: 'PENDING' },
      data: { approvalStatus: 'EXECUTING' },
    });
    if (lock.count === 0) return reply.code(409).send({ error: 'Tool execution already claimed or finalized concurrently.' });

    const result = await tool.execute(validatedParams.data, admin);
    const updated = await prisma.aiToolAuditLog.update({
      where: { id: auditId },
      data: {
        approvalStatus: 'APPROVED',
        executionResult: { approvedBy: admin.email, approvedAt: new Date().toISOString(), summary: result.summary, data: result.data } as any,
        success: result.success,
        errorMessage: result.error || null,
      },
    });
    return reply.send({ success: result.success, status: 'APPROVED', summary: result.summary, data: result.data, record: updated });
  });

  // 7. Providers (Hardware recommendations + Hugging Face)
  app.get('/api/admin/intelligence/providers', async (request, reply) => {
    const admin = await requireAdmin(request, reply, 'overview');
    if (!admin) return;
    const query = request.query as Record<string, string | undefined>;
    const ramGb = Number(query.ramGb || '16');
    const diskGb = Number(query.diskGb || '40');
    return reply.send({
      ollama: { running: false, models: [], note: 'Probe local Ollama directly from browser or desktop client.' },
      recommendations: recommendModelsForHardware(ramGb, diskGb),
    });
  });

  app.post('/api/admin/intelligence/providers', async (request, reply) => {
    const admin = await requireAdmin(request, reply, 'overview');
    if (!admin) return;
    const parsed = ProviderActionSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid provider action payload.' });
    const data = parsed.data;
    if (data.action === 'hf_validate') {
      const res = await validateHuggingFaceToken(data.token);
      return reply.code(res.valid ? 200 : 400).send(res);
    }
    if (data.action === 'hf_search') {
      const models = await searchHuggingFaceModels({ query: data.query, ggufOnly: data.ggufOnly, limit: data.limit, token: data.token });
      return reply.send({ models });
    }
    const inspection = await inspectHuggingFaceModelFiles(data.repoId, data.token);
    return reply.send(inspection);
  });

  // 8. Conversations
  app.get('/api/admin/intelligence/conversations', async (request, reply) => {
    const admin = await requireAdmin(request, reply, 'overview');
    if (!admin) return;
    const q = ((request.query as Record<string, string | undefined>).q || '').trim();
    const where: any = admin.isSuperAdmin ? {} : { adminEmail: admin.email };
    if (q) where.title = { contains: q, mode: 'insensitive' };
    const conversations = await prisma.aiConversation.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      take: 40,
      include: { _count: { select: { messages: true } } },
    });
    return reply.send({ conversations });
  });

  app.get('/api/admin/intelligence/conversations/:id', async (request, reply) => {
    const admin = await requireAdmin(request, reply, 'overview');
    if (!admin) return;
    const { id } = request.params as { id: string };
    const conversation = await prisma.aiConversation.findUnique({
      where: { id },
      include: { messages: { orderBy: { createdAt: 'asc' }, take: 100 } },
    });
    if (!conversation || (conversation.adminEmail !== admin.email && !admin.isSuperAdmin)) {
      return reply.code(404).send({ error: 'Conversation not found.' });
    }
    return reply.send({ conversation });
  });

  app.delete('/api/admin/intelligence/conversations', async (request, reply) => {
    const admin = await requireAdmin(request, reply, 'overview');
    if (!admin) return;
    const query = request.query as Record<string, string | undefined>;
    if (query.all === 'true') {
      const where: any = admin.isSuperAdmin ? {} : { adminEmail: admin.email };
      const result = await prisma.aiConversation.deleteMany({ where });
      return reply.send({ success: true, deletedCount: result.count });
    }
    const parsed = z.object({ id: z.string().uuid() }).safeParse(query);
    if (!parsed.success) return reply.code(400).send({ error: 'Valid conversation id is required.' });
    const existing = await prisma.aiConversation.findUnique({ where: { id: parsed.data.id } });
    if (!existing || (existing.adminEmail !== admin.email && !admin.isSuperAdmin)) {
      return reply.code(404).send({ error: 'Not found or forbidden.' });
    }
    await prisma.aiConversation.delete({ where: { id: parsed.data.id } });
    return reply.send({ success: true });
  });

  // 9. Knowledge Base
  app.get('/api/admin/intelligence/knowledge', async (request, reply) => {
    const admin = await requireAdmin(request, reply, 'overview');
    if (!admin) return;
    await ensureSeededKnowledge(admin.email);
    const q = ((request.query as Record<string, string | undefined>).q || '').trim();
    const documents = q
      ? await searchKnowledgeBase(q, 20)
      : await prisma.aiKnowledgeDocument.findMany({ orderBy: { updatedAt: 'desc' }, take: 50 });
    return reply.send({ documents });
  });

  app.post('/api/admin/intelligence/knowledge', async (request, reply) => {
    const admin = await requireAdmin(request, reply, 'overview');
    if (!admin) return;
    const parsed = KnowledgeCreateSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid knowledge document.' });
    if (
      (parsed.data.category === 'PLATFORM_DOCS' || parsed.data.category === 'BUSINESS_RULES') &&
      !admin.isSuperAdmin &&
      !admin.permissions?.system
    ) {
      return reply.code(403).send({ error: 'Forbidden: Modifying PLATFORM_DOCS or BUSINESS_RULES requires Super Admin or System permission.' });
    }
    const doc = await prisma.aiKnowledgeDocument.create({ data: { ...parsed.data, createdBy: admin.email } });
    return reply.send({ document: doc });
  });

  // 10. Automations
  app.get('/api/admin/intelligence/automations', async (request, reply) => {
    const admin = await requireAdmin(request, reply, 'overview');
    if (!admin) return;
    const rules = await prisma.aiAutomationRule.findMany({
      orderBy: { createdAt: 'desc' },
      include: { runs: { orderBy: { createdAt: 'desc' }, take: 5 } },
    });
    return reply.send({ rules });
  });

  app.post('/api/admin/intelligence/automations', async (request, reply) => {
    const admin = await requireAdmin(request, reply, 'overview');
    if (!admin) return;
    const parsed = AutomationActionSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid automation payload.' });
    const data = parsed.data;
    if (data.action === 'create') {
      const tool = findRegisteredTool(data.actionTool);
      if (!tool || !tool.readOnly) {
        return reply.code(400).send({ error: 'Automations may only execute verified Level 1 read-only tools.' });
      }
      const rule = await prisma.aiAutomationRule.create({
        data: {
          name: data.name,
          description: data.description,
          triggerType: data.triggerType,
          scheduleExpr: data.scheduleExpr || null,
          actionTool: tool.name,
          actionParams: data.actionParams as any,
          requiredModule: tool.requiredModule,
          createdBy: admin.email,
        },
      });
      return reply.send({ rule });
    }
    if (data.action === 'toggle') {
      const existingRule = await prisma.aiAutomationRule.findUnique({ where: { id: data.ruleId } });
      if (!existingRule) return reply.code(404).send({ error: 'Automation rule not found.' });
      if (!hasModulePermission(admin, existingRule.requiredModule as AdminModuleId)) {
        return reply.code(403).send({ error: `Forbidden: lacks ${existingRule.requiredModule} permission.` });
      }
      const rule = await prisma.aiAutomationRule.update({ where: { id: data.ruleId }, data: { enabled: data.enabled } });
      return reply.send({ rule });
    }
    const rule = await prisma.aiAutomationRule.findUnique({ where: { id: data.ruleId } });
    if (!rule) return reply.code(404).send({ error: 'Automation rule not found.' });
    const tool = findRegisteredTool(rule.actionTool);
    if (!tool || !tool.readOnly) return reply.code(403).send({ error: 'Automation tool must be read-only.' });
    if (!hasModulePermission(admin, tool.requiredModule, tool.requiresSuperAdmin)) {
      return reply.code(403).send({ error: `Forbidden: lacks ${tool.requiredModule} permission.` });
    }
    const validated = tool.schema.safeParse(rule.actionParams || {});
    if (!validated.success) return reply.code(400).send({ error: 'Automation parameters failed validation.' });
    const result = await tool.execute(validated.data, admin);
    const run = await prisma.aiAutomationRun.create({
      data: { ruleId: rule.id, status: result.success ? 'SUCCESS' : 'FAILED', summary: result.summary, outputData: result.data as any, executedBy: admin.email },
    });
    await prisma.aiAutomationRule.update({ where: { id: rule.id }, data: { lastRunAt: new Date() } });
    return reply.send({ run, result });
  });

  // 11. Reports CSV Export
  app.get('/api/admin/intelligence/reports/export', async (request, reply) => {
    const admin = await requireAdmin(request, reply, 'analytics');
    if (!admin) return;
    const period = (request.query as Record<string, string | undefined>).period || 'monthly';
    const days = period === 'daily' ? 1 : period === 'weekly' ? 7 : 30;
    const now = new Date();
    const start = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
    const [users, cards, events, tickets] = await Promise.all([
      prisma.user.count({ where: { createdAt: { gte: start } } }),
      prisma.card.count({ where: { createdAt: { gte: start } } }),
      prisma.securityEvent.count({ where: { createdAt: { gte: start } } }),
      prisma.supportTicket.count({ where: { createdAt: { gte: start } } }),
    ]);
    const rows = [
      ['Metric', 'Value', 'Period', 'WindowStart', 'WindowEnd'],
      ['New Users', String(users), period, start.toISOString(), now.toISOString()],
      ['New NFC Cards', String(cards), period, start.toISOString(), now.toISOString()],
      ['Security Events', String(events), period, start.toISOString(), now.toISOString()],
      ['Support Tickets', String(tickets), period, start.toISOString(), now.toISOString()],
    ];
    const sanitize = (cell: string) => `"${(/^[=+\-@\t\r]/.test(cell) ? `'${cell}` : cell).replace(/"/g, '""')}"`;
    const csv = rows.map((r) => r.map(sanitize).join(',')).join('\n');
    return reply
      .header('Content-Type', 'text/csv; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="tapfolio-intelligence-${period}-report.csv"`)
      .send(csv);
  });
}
