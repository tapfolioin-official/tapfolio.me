import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/db';
import { verifyAdmin } from '@/lib/admin-auth';
import { withTransactionSecurity } from '@/lib/security';
import { recordAuditLog } from '@/lib/audit';

export const GET = withTransactionSecurity(async (request: NextRequest) => {
  const admin = await verifyAdmin(request, 'overview');
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  const search = request.nextUrl.searchParams.get('q')?.trim() || '';
  const where: any = admin.isSuperAdmin ? {} : { adminEmail: admin.email };
  if (search) {
    where.title = { contains: search, mode: 'insensitive' };
  }

  const conversations = await prisma.aiConversation.findMany({
    where,
    orderBy: { updatedAt: 'desc' },
    take: 40,
    include: {
      _count: { select: { messages: true } },
    },
  });

  return NextResponse.json({ conversations });
});

export const POST = withTransactionSecurity(async (request: NextRequest) => {
  const admin = await verifyAdmin(request, 'overview');
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  const body = await request.json().catch(() => ({}));
  const title = typeof body?.title === 'string' && body.title.trim() ? body.title.trim().slice(0, 80) : 'New Intelligence Session';
  const source = body?.source === 'DESKTOP_TAURI' ? 'DESKTOP_TAURI' : 'WEB_ADMIN';

  const conversation = await prisma.aiConversation.create({
    data: {
      adminEmail: admin.email,
      title,
      source,
    },
  });

  return NextResponse.json({ conversation });
});

export const DELETE = withTransactionSecurity(async (request: NextRequest) => {
  const admin = await verifyAdmin(request, 'overview');
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  const clearAll = request.nextUrl.searchParams.get('all') === 'true';
  if (clearAll) {
    const where: any = admin.isSuperAdmin ? {} : { adminEmail: admin.email };
    const result = await prisma.aiConversation.deleteMany({ where });
    void recordAuditLog({
      action: 'AI_CLEAR_ALL_SESSIONS',
      module: 'intelligence',
      adminId: admin.id,
      actorEmail: admin.email,
      targetType: 'AiConversation',
      targetId: 'ALL',
      after: { deletedCount: result.count },
      request,
    });
    return NextResponse.json({ success: true, deletedCount: result.count });
  }

  const schema = z.object({ id: z.string().uuid() });
  const parsed = schema.safeParse({ id: request.nextUrl.searchParams.get('id') });
  if (!parsed.success) {
    return NextResponse.json({ error: 'Valid conversation id is required.' }, { status: 400 });
  }

  const existing = await prisma.aiConversation.findUnique({ where: { id: parsed.data.id } });
  if (!existing || (existing.adminEmail !== admin.email && !admin.isSuperAdmin)) {
    return NextResponse.json({ error: 'Not found or forbidden.' }, { status: 404 });
  }

  await prisma.aiConversation.delete({ where: { id: parsed.data.id } });
  void recordAuditLog({
    action: 'AI_DELETE_SESSION',
    module: 'intelligence',
    adminId: admin.id,
    actorEmail: admin.email,
    targetType: 'AiConversation',
    targetId: parsed.data.id,
    request,
  });
  return NextResponse.json({ success: true });
});
