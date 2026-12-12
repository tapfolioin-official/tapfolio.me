import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/db';
import { verifyAdmin } from '@/lib/admin-auth';
import { withTransactionSecurity } from '@/lib/security';
import { DEFAULT_AI_PROVIDER_CONFIG, AiProviderConfig } from '@/lib/intelligence/types';
import { runIntelligenceTurn } from '@/lib/intelligence/agent';
import { assertLoopbackUrl } from '@/lib/intelligence/security-guards';
import { recordAuditLog } from '@/lib/audit';

const chatRateLimits = new Map<string, { count: number; resetAt: number }>();
const CHAT_LIMIT_PER_MIN = 20;

function checkAdminChatRateLimit(email: string): boolean {
  const now = Date.now();
  const entry = chatRateLimits.get(email);
  if (!entry || now > entry.resetAt) {
    chatRateLimits.set(email, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (entry.count >= CHAT_LIMIT_PER_MIN) return false;
  entry.count += 1;
  return true;
}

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

export const POST = withTransactionSecurity(async (request: NextRequest) => {
  const admin = await verifyAdmin(request, 'overview');
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized: Administrator access required.' }, { status: 403 });
  }

  if (!checkAdminChatRateLimit(admin.email)) {
    return NextResponse.json(
      { error: 'Rate limit exceeded: Too many AI requests. Please wait a minute.', code: 'RATE_LIMIT_EXCEEDED' },
      { status: 429 }
    );
  }

  const rawBody = await request.json();
  const parsed = ChatRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid chat request payload.', details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { conversationId, message, source, config: clientConfig } = parsed.data;
  const mergedConfig: AiProviderConfig = {
    ...DEFAULT_AI_PROVIDER_CONFIG,
    ...(clientConfig || {}),
  };

  try {
    mergedConfig.ollamaEndpoint = assertLoopbackUrl(mergedConfig.ollamaEndpoint, 'Ollama endpoint');
    if (mergedConfig.localGgufEndpoint) {
      mergedConfig.localGgufEndpoint = assertLoopbackUrl(mergedConfig.localGgufEndpoint, 'Local GGUF endpoint');
    }
  } catch (ssrfErr: any) {
    return NextResponse.json(
      { error: ssrfErr?.message || 'Invalid local endpoint.', code: 'SSRF_BLOCKED' },
      { status: 400 }
    );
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
    .map((m) => ({
      role: m.role as 'user' | 'assistant',
      content: m.content,
    }));

  try {
    const result = await runIntelligenceTurn({
      admin,
      config: mergedConfig,
      userMessage: message,
      history,
      source,
    });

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

    void recordAuditLog({
      action: 'AI_CHAT_QUERY',
      module: 'intelligence',
      adminId: admin.id,
      actorEmail: admin.email,
      targetType: 'AiConversation',
      targetId: convId,
      after: {
        prompt: message.slice(0, 200),
        provider: result.providerUsed,
        model: result.modelUsed,
        toolsExecuted: result.toolsExecuted,
        source,
      },
      request,
    });

    return NextResponse.json({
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
    return NextResponse.json(
      {
        conversationId: convId,
        error: err?.message || 'AI provider failed to process request.',
        code: String(err?.message || '').includes('LOCAL_ONLY_PRIVACY_BLOCK')
          ? 'LOCAL_ONLY_PRIVACY_BLOCK'
          : 'AI_PROVIDER_ERROR',
      },
      { status: 502 }
    );
  }
});
