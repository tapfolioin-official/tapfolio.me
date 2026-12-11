import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/db';
import { verifyAdmin } from '@/lib/admin-auth';
import { withTransactionSecurity } from '@/lib/security';
import { ensureSeededKnowledge, searchKnowledgeBase } from '@/lib/intelligence/rag/knowledge-base';

const KnowledgeCreateSchema = z.object({
  category: z.enum(['PLATFORM_DOCS', 'BUSINESS_RULES', 'ADMIN_PREFERENCE', 'OPERATIONAL_NOTE']),
  title: z.string().min(3).max(160),
  content: z.string().min(10).max(8000),
  tags: z.array(z.string()).optional().default([]),
});

export const GET = withTransactionSecurity(async (request: NextRequest) => {
  const admin = await verifyAdmin(request, 'overview');
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  await ensureSeededKnowledge(admin.email);
  const q = request.nextUrl.searchParams.get('q')?.trim() || '';
  const documents = q
    ? await searchKnowledgeBase(q, 20)
    : await prisma.aiKnowledgeDocument.findMany({ orderBy: { updatedAt: 'desc' }, take: 50 });

  return NextResponse.json({ documents });
});

export const POST = withTransactionSecurity(async (request: NextRequest) => {
  const admin = await verifyAdmin(request, 'overview');
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  const parsed = KnowledgeCreateSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid knowledge document.', details: parsed.error.flatten() }, { status: 400 });
  }

  // Prevent stored prompt injection into global system knowledge by non-system/non-super-admin roles
  if (
    (parsed.data.category === 'PLATFORM_DOCS' || parsed.data.category === 'BUSINESS_RULES') &&
    !admin.isSuperAdmin &&
    !admin.permissions?.system
  ) {
    return NextResponse.json(
      { error: 'Forbidden: Modifying PLATFORM_DOCS or BUSINESS_RULES requires Super Admin or System permission.' },
      { status: 403 }
    );
  }

  const doc = await prisma.aiKnowledgeDocument.create({
    data: {
      ...parsed.data,
      createdBy: admin.email,
    },
  });

  return NextResponse.json({ document: doc });
});
