import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/db';
import { verifyAdmin } from '@/lib/admin-auth';
import { withTransactionSecurity } from '@/lib/security';
import { toOpenAiToolSchemas } from '@/lib/intelligence/tools/registry';
import { TAPFOLIO_TOOLS } from '@/lib/intelligence/tools/handlers';
import { ensureSeededKnowledge, searchKnowledgeBase } from '@/lib/intelligence/rag/knowledge-base';
import { recordAuditLog } from '@/lib/audit';

const PrepareSchema = z.object({
  conversationId: z.string().uuid().optional().nullable(),
  message: z.string().min(1).max(4000),
  provider: z.string().optional().default('ollama'),
  model: z.string().optional().default('qwen2.5:3b'),
  source: z.enum(['WEB_ADMIN', 'DESKTOP_TAURI']).optional().default('WEB_ADMIN'),
});

export const POST = withTransactionSecurity(async (request: NextRequest) => {
  const admin = await verifyAdmin(request, 'overview');
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized: Administrator access required.' }, { status: 403 });
  }

  const parsed = PrepareSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid prepare payload.', details: parsed.error.flatten() }, { status: 400 });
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
    data: {
      conversationId: convId,
      role: 'user',
      content: message,
      provider,
      model,
    },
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

  void recordAuditLog({
    action: 'AI_CHAT_QUERY',
    module: 'intelligence',
    adminId: admin.id,
    actorEmail: admin.email,
    targetType: 'AiConversation',
    targetId: convId,
    after: {
      prompt: message.slice(0, 200),
      provider,
      model,
      source,
    },
    request,
  });

  return NextResponse.json({
    conversationId: convId,
    systemPrompt,
    history,
    tools: toOpenAiToolSchemas(TAPFOLIO_TOOLS, admin),
  });
});
