import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/db';
import { verifyAdmin } from '@/lib/admin-auth';
import { withTransactionSecurity } from '@/lib/security';
import { redactSensitiveText } from '@/lib/intelligence/agent';

const SaveMessageSchema = z.object({
  conversationId: z.string().uuid(),
  content: z.string().min(1).max(16000),
  provider: z.string().optional().default('ollama'),
  model: z.string().optional().default('qwen2.5:3b'),
  structuredData: z.any().optional().nullable(),
  toolCalls: z.any().optional().nullable(),
  approvalStatus: z.enum(['NONE', 'PENDING']).optional().default('NONE'),
});

export const POST = withTransactionSecurity(async (request: NextRequest) => {
  const admin = await verifyAdmin(request, 'overview');
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  const parsed = SaveMessageSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid message payload.' }, { status: 400 });
  }

  const conv = await prisma.aiConversation.findUnique({ where: { id: parsed.data.conversationId } });
  if (!conv || (conv.adminEmail !== admin.email && !admin.isSuperAdmin)) {
    return NextResponse.json({ error: 'Conversation not found or forbidden.' }, { status: 404 });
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

  return NextResponse.json({ messageId: msg.id });
});
