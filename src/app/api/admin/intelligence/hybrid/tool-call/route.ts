import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/db';
import { verifyAdmin } from '@/lib/admin-auth';
import { withTransactionSecurity } from '@/lib/security';
import { hasModulePermission, isProhibitedTool } from '@/lib/intelligence/tools/registry';
import { findRegisteredTool } from '@/lib/intelligence/tools/handlers';
import { redactSensitiveText } from '@/lib/intelligence/agent';
import { recordAuditLog } from '@/lib/audit';

const HybridToolCallSchema = z.object({
  conversationId: z.string().uuid().optional().nullable(),
  toolName: z.string().min(1).max(120),
  arguments: z.record(z.string(), z.any()).optional().default({}),
  source: z.enum(['WEB_ADMIN', 'DESKTOP_TAURI']).optional().default('WEB_ADMIN'),
});

export const POST = withTransactionSecurity(async (request: NextRequest) => {
  const admin = await verifyAdmin(request, 'overview');
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized: Administrator access required.' }, { status: 403 });
  }

  const parsed = HybridToolCallSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid tool-call payload.', details: parsed.error.flatten() }, { status: 400 });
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
    return NextResponse.json({ status: 'BLOCKED', error: 'BLOCKED_LEVEL_4_OPERATION' }, { status: 403 });
  }

  const tool = findRegisteredTool(toolName);
  if (!tool) {
    return NextResponse.json({ status: 'ERROR', error: `Unknown tool: ${toolName}` }, { status: 404 });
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
    return NextResponse.json(
      { status: 'FORBIDDEN', error: `Forbidden: lacks ${tool.requiredModule} permission.` },
      { status: 403 }
    );
  }

  const validatedArgs = tool.schema.safeParse(rawArgs);
  if (!validatedArgs.success) {
    return NextResponse.json(
      { status: 'INVALID_PARAMS', error: 'Invalid tool parameters', details: validatedArgs.error.flatten() },
      { status: 400 }
    );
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

    return NextResponse.json({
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

  void recordAuditLog({
    action: `AI_TOOL_${tool.name.toUpperCase()}`,
    module: 'intelligence',
    adminId: admin.id,
    actorEmail: admin.email,
    targetType: 'AiTool',
    targetId: tool.name,
    after: { summary: out.summary.slice(0, 200), source },
    request,
  });

  return NextResponse.json({
    status: 'EXECUTED',
    summary: redactSensitiveText(out.summary),
    data: out.data,
    structuredData: out.structured || null,
  });
});
