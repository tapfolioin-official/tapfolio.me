import prisma from '@/lib/db';

export interface RecordAuditLogParams {
  action: string;
  module:
    | 'auth'
    | 'system'
    | 'platform'
    | 'content'
    | 'crm'
    | 'seo'
    | 'analytics'
    | 'revenue'
    | 'support'
    | 'communication'
    | 'security'
    | 'intelligence';
  adminId?: number | null;
  actorEmail?: string | null;
  targetId?: string | number | null;
  targetType?: string | null;
  before?: Record<string, any> | null;
  after?: Record<string, any> | null;
  request?: Request | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

function parseDeviceFromUserAgent(ua: string | null | undefined): string | null {
  if (!ua) return null;
  if (/mobile|android|iphone|ipad/i.test(ua)) return 'Mobile';
  if (/macintosh|windows|linux/i.test(ua)) return 'Desktop';
  if (/curl|node|undici|axios|postman/i.test(ua)) return 'API / CLI';
  return 'Web';
}

export async function recordAuditLog(params: RecordAuditLogParams): Promise<void> {
  try {
    let resolvedAdminId: number | undefined =
      typeof params.adminId === 'number' && params.adminId > 0 ? params.adminId : undefined;

    if (!resolvedAdminId && params.actorEmail) {
      const adminRow = await prisma.admin
        .findUnique({
          where: { email: params.actorEmail.toLowerCase().trim() },
          select: { id: true },
        })
        .catch(() => null);
      if (adminRow?.id) {
        resolvedAdminId = adminRow.id;
      }
    }

    const reqHeaders = params.request?.headers;
    const forwardedFor = reqHeaders?.get('x-forwarded-for');
    const ipAddress =
      params.ipAddress ??
      (forwardedFor ? forwardedFor.split(',')[0].trim() : reqHeaders?.get('x-real-ip')) ??
      null;
    const userAgent = params.userAgent ?? reqHeaders?.get('user-agent') ?? null;
    const device = parseDeviceFromUserAgent(userAgent);

    const afterPayload =
      params.actorEmail || params.after
        ? {
            ...(params.after || {}),
            ...(params.actorEmail && !(params.after && 'actor' in params.after)
              ? { actor: params.actorEmail }
              : {}),
          }
        : undefined;

    await prisma.auditLog.create({
      data: {
        adminId: resolvedAdminId,
        action: params.action,
        module: params.module,
        targetId: params.targetId !== undefined && params.targetId !== null ? String(params.targetId) : null,
        targetType: params.targetType ?? null,
        before: params.before ? (params.before as any) : undefined,
        after: afterPayload ? (afterPayload as any) : undefined,
        ipAddress,
        device,
        userAgent: userAgent ? userAgent.slice(0, 500) : null,
      },
    });
  } catch (err) {
    console.error('[AUDIT_LOG] Non-fatal error recording audit log:', err);
  }
}
