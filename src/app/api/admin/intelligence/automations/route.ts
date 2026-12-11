import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/db';
import { verifyAdmin } from '@/lib/admin-auth';
import { withTransactionSecurity } from '@/lib/security';
import { findRegisteredTool } from '@/lib/intelligence/tools/handlers';
import { hasModulePermission } from '@/lib/intelligence/tools/registry';

const DEFAULT_AUTOMATION_RULES = [
  {
    name: 'Daily Platform Health & Growth Briefing',
    description: 'Summarizes user signups, active NFC cards, support tickets, and security alerts.',
    triggerType: 'CRON',
    scheduleExpr: '0 9 * * *',
    actionTool: 'get_platform_overview',
    actionParams: {},
    requiredModule: 'overview',
    enabled: true,
  },
  {
    name: 'UEBA Security & Failed Auth Sweep',
    description: 'Checks recent security events, open UEBA alerts, and quarantined IPs.',
    triggerType: 'CRON',
    scheduleExpr: '*/30 * * * *',
    actionTool: 'get_security_events',
    actionParams: { severity: 'ALL', limit: 12 },
    requiredModule: 'security',
    enabled: true,
  },
  {
    name: 'Unresolved Support Ticket Digest',
    description: 'Lists open customer support tickets requiring administrator attention.',
    triggerType: 'MANUAL',
    scheduleExpr: null,
    actionTool: 'get_support_tickets',
    actionParams: { status: 'OPEN', limit: 15 },
    requiredModule: 'support',
    enabled: true,
  },
];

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
  z.object({
    action: z.literal('toggle'),
    ruleId: z.string().uuid(),
    enabled: z.boolean(),
  }),
  z.object({
    action: z.literal('run'),
    ruleId: z.string().uuid(),
  }),
]);

export const GET = withTransactionSecurity(async (request: NextRequest) => {
  const admin = await verifyAdmin(request, 'overview');
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  const count = await prisma.aiAutomationRule.count();
  if (count === 0) {
    await prisma.aiAutomationRule.createMany({
      data: DEFAULT_AUTOMATION_RULES.map((r) => ({
        ...r,
        createdBy: admin.email,
      })),
    });
  }

  const rules = await prisma.aiAutomationRule.findMany({
    orderBy: { createdAt: 'desc' },
    include: {
      runs: {
        orderBy: { createdAt: 'desc' },
        take: 5,
      },
    },
  });

  return NextResponse.json({ rules });
});

export const POST = withTransactionSecurity(async (request: NextRequest) => {
  const admin = await verifyAdmin(request, 'overview');
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  const parsed = AutomationActionSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid automation payload.', details: parsed.error.flatten() }, { status: 400 });
  }

  const data = parsed.data;

  if (data.action === 'create') {
    const tool = findRegisteredTool(data.actionTool);
    if (!tool || !tool.readOnly) {
      return NextResponse.json(
        { error: 'Automations may only execute verified Level 1 read-only tools. Autonomous production mutations are forbidden.' },
        { status: 400 }
      );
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
    return NextResponse.json({ rule });
  }

  if (data.action === 'toggle') {
    const existingRule = await prisma.aiAutomationRule.findUnique({ where: { id: data.ruleId } });
    if (!existingRule) {
      return NextResponse.json({ error: 'Automation rule not found.' }, { status: 404 });
    }
    if (!hasModulePermission(admin, existingRule.requiredModule as any)) {
      return NextResponse.json(
        { error: `Forbidden: lacks ${existingRule.requiredModule} permission to modify this automation.` },
        { status: 403 }
      );
    }
    const rule = await prisma.aiAutomationRule.update({
      where: { id: data.ruleId },
      data: { enabled: data.enabled },
    });
    return NextResponse.json({ rule });
  }

  // action === 'run'
  const rule = await prisma.aiAutomationRule.findUnique({ where: { id: data.ruleId } });
  if (!rule) {
    return NextResponse.json({ error: 'Automation rule not found.' }, { status: 404 });
  }

  const tool = findRegisteredTool(rule.actionTool);
  if (!tool || !tool.readOnly) {
    return NextResponse.json({ error: 'Automation tool must be a verified read-only tool.' }, { status: 403 });
  }

  if (!hasModulePermission(admin, tool.requiredModule, tool.requiresSuperAdmin)) {
    return NextResponse.json({ error: `Forbidden: lacks ${tool.requiredModule} permission.` }, { status: 403 });
  }

  const validated = tool.schema.safeParse(rule.actionParams || {});
  if (!validated.success) {
    return NextResponse.json({ error: 'Automation parameters failed validation.' }, { status: 400 });
  }

  const result = await tool.execute(validated.data, admin);
  const run = await prisma.aiAutomationRun.create({
    data: {
      ruleId: rule.id,
      status: result.success ? 'SUCCESS' : 'FAILED',
      summary: result.summary,
      outputData: result.data as any,
      executedBy: admin.email,
    },
  });

  await prisma.aiAutomationRule.update({
    where: { id: rule.id },
    data: { lastRunAt: new Date() },
  });

  return NextResponse.json({ run, result });
});
