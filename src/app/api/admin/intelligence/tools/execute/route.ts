import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/db';
import { verifyAdmin } from '@/lib/admin-auth';
import { withTransactionSecurity } from '@/lib/security';
import { findRegisteredTool } from '@/lib/intelligence/tools/handlers';
import { hasModulePermission } from '@/lib/intelligence/tools/registry';

const ExecuteSchema = z.object({
  auditId: z.string().uuid(),
  decision: z.enum(['APPROVE', 'REJECT']),
});

export const GET = withTransactionSecurity(async (request: NextRequest) => {
  const admin = await verifyAdmin(request, 'security');
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  const logs = await prisma.aiToolAuditLog.findMany({
    orderBy: { createdAt: 'desc' },
    take: 50,
  });

  return NextResponse.json({ logs });
});

export const POST = withTransactionSecurity(async (request: NextRequest) => {
  const admin = await verifyAdmin(request, 'overview');
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  const parsed = ExecuteSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid approval payload.' }, { status: 400 });
  }

  const { auditId, decision } = parsed.data;
  const record = await prisma.aiToolAuditLog.findUnique({ where: { id: auditId } });
  if (!record) {
    return NextResponse.json({ error: 'Pending tool audit record not found.' }, { status: 404 });
  }

  if (record.actorEmail !== admin.email && !admin.isSuperAdmin) {
    return NextResponse.json(
      { error: 'Forbidden: Only the initiating administrator or a Super Admin may approve or reject this action.' },
      { status: 403 }
    );
  }

  if (record.approvalStatus !== 'PENDING') {
    return NextResponse.json(
      { error: `Tool execution already finalized with status: ${record.approvalStatus}` },
      { status: 409 }
    );
  }

  if (decision === 'REJECT') {
    const lock = await prisma.aiToolAuditLog.updateMany({
      where: { id: auditId, approvalStatus: 'PENDING' },
      data: {
        approvalStatus: 'REJECTED',
        executionResult: { rejectedBy: admin.email, rejectedAt: new Date().toISOString() } as any,
      },
    });
    if (lock.count === 0) {
      return NextResponse.json({ error: 'Tool execution already finalized concurrently.' }, { status: 409 });
    }
    const updated = await prisma.aiToolAuditLog.findUnique({ where: { id: auditId } });
    return NextResponse.json({ success: true, status: 'REJECTED', record: updated });
  }

  const tool = findRegisteredTool(record.toolName);
  if (!tool || tool.approvalLevel >= 4) {
    return NextResponse.json({ error: 'Tool is prohibited or unavailable.' }, { status: 403 });
  }

  if (!hasModulePermission(admin, tool.requiredModule, tool.requiresSuperAdmin)) {
    return NextResponse.json(
      { error: `Forbidden: Administrator lacks permission for module "${tool.requiredModule}".` },
      { status: 403 }
    );
  }

  const validatedParams = tool.schema.safeParse(record.inputParams);
  if (!validatedParams.success) {
    return NextResponse.json({ error: 'Stored parameters failed validation.' }, { status: 400 });
  }

  // Atomic lock to prevent concurrent duplicate execution (TOCTOU)
  const lock = await prisma.aiToolAuditLog.updateMany({
    where: { id: auditId, approvalStatus: 'PENDING' },
    data: { approvalStatus: 'EXECUTING' },
  });
  if (lock.count === 0) {
    return NextResponse.json({ error: 'Tool execution already claimed or finalized concurrently.' }, { status: 409 });
  }

  const result = await tool.execute(validatedParams.data, admin);
  const updated = await prisma.aiToolAuditLog.update({
    where: { id: auditId },
    data: {
      approvalStatus: 'APPROVED',
      executionResult: {
        approvedBy: admin.email,
        approvedAt: new Date().toISOString(),
        summary: result.summary,
        data: result.data,
      } as any,
      success: result.success,
      errorMessage: result.error || null,
    },
  });

  return NextResponse.json({
    success: result.success,
    status: 'APPROVED',
    summary: result.summary,
    data: result.data,
    record: updated,
  });
});
