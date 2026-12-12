import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';
import {
  verifyAdmin,
  PRIMARY_SUPER_ADMIN_EMAILS,
  isPrimarySuperAdmin,
} from '@/lib/admin-auth';

export const dynamic = 'force-dynamic';

type ActivityCategory =
  | 'AUTH_LOGIN'
  | 'AUTH_LOGOUT'
  | 'ADMIN_ACTION'
  | 'AI_ACTIVITY'
  | 'SECURITY';

interface UnifiedActivityEvent {
  id: string;
  adminId: number | null;
  userId: number | null;
  actorEmail: string;
  actorName: string;
  actorRole: string;
  category: ActivityCategory;
  action: string;
  module: string;
  details: string;
  ipAddress: string | null;
  device: string | null;
  status: 'SUCCESS' | 'FAILED' | 'WARNING' | 'INFO';
  createdAt: string;
  rawMeta?: Record<string, any> | null;
}

export async function GET(request: NextRequest) {
  try {
    const caller = await verifyAdmin(request, 'security');
    if (!caller) {
      return NextResponse.json(
        { error: 'Unauthorized: Security administrator clearance required.' },
        { status: 403 }
      );
    }

    const url = new URL(request.url);
    const filterAdminId = url.searchParams.get('adminId')?.trim() || '';
    const filterUserId = url.searchParams.get('userId')?.trim() || '';
    const filterEmail = url.searchParams.get('email')?.trim().toLowerCase() || '';
    const category = (url.searchParams.get('category')?.trim().toUpperCase() || 'ALL') as
      | 'ALL'
      | ActivityCategory;
    const sortBy = url.searchParams.get('sortBy')?.trim() || 'newest';
    const q = url.searchParams.get('q')?.trim().toLowerCase() || '';
    const format = url.searchParams.get('format')?.trim().toLowerCase() || '';

    // 1. Build complete Admin <-> User identity map
    const dbAdmins = await prisma.admin.findMany({
      orderBy: { id: 'asc' },
    });

    const allEmails = Array.from(
      new Set([
        ...dbAdmins.map((a) => a.email.toLowerCase()),
        ...PRIMARY_SUPER_ADMIN_EMAILS.map((e) => e.toLowerCase()),
      ])
    );

    const matchedUsers = await prisma.user.findMany({
      where: { email: { in: allEmails } },
      select: {
        id: true,
        email: true,
        name: true,
        tokenVersion: true,
      },
    });

    const userByEmail = new Map<string, (typeof matchedUsers)[number]>();
    const userById = new Map<number, (typeof matchedUsers)[number]>();
    for (const u of matchedUsers) {
      userByEmail.set(u.email.toLowerCase(), u);
      userById.set(u.id, u);
    }

    const adminByEmail = new Map<
      string,
      { adminId: number | null; userId: number | null; email: string; name: string; role: string }
    >();
    const adminById = new Map<
      number,
      { adminId: number | null; userId: number | null; email: string; name: string; role: string }
    >();

    for (const a of dbAdmins) {
      const emailLower = a.email.toLowerCase();
      const u = userByEmail.get(emailLower);
      const entry = {
        adminId: a.id,
        userId: u?.id ?? null,
        email: emailLower,
        name: u?.name || emailLower.split('@')[0],
        role: String(a.role),
      };
      adminByEmail.set(emailLower, entry);
      adminById.set(a.id, entry);
    }

    for (const email of PRIMARY_SUPER_ADMIN_EMAILS) {
      const emailLower = email.toLowerCase();
      if (!adminByEmail.has(emailLower)) {
        const u = userByEmail.get(emailLower);
        adminByEmail.set(emailLower, {
          adminId: null,
          userId: u?.id ?? null,
          email: emailLower,
          name: u?.name || emailLower.split('@')[0],
          role: 'SUPER_ADMIN',
        });
      }
    }

    const adminUserIds = matchedUsers.map((u) => u.id);

    // 2. Fetch real telemetry from AuditLog, LoginHistory, RevokedToken, and AiToolAuditLog
    const [auditLogs, loginHistory, revokedTokens, aiToolLogs] = await Promise.all([
      prisma.auditLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: 300,
        include: {
          admin: {
            select: { id: true, email: true, role: true },
          },
        },
      }),
      adminUserIds.length > 0
        ? prisma.loginHistory.findMany({
            where: { userId: { in: adminUserIds } },
            orderBy: { createdAt: 'desc' },
            take: 200,
          })
        : Promise.resolve([]),
      adminUserIds.length > 0
        ? prisma.revokedToken.findMany({
            where: { userId: { in: adminUserIds } },
            orderBy: { createdAt: 'desc' },
            take: 150,
          })
        : Promise.resolve([]),
      prisma.aiToolAuditLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: 150,
      }),
    ]);

    const events: UnifiedActivityEvent[] = [];

    // Map AuditLogs
    for (const log of auditLogs) {
      const afterObj = (log.after && typeof log.after === 'object' ? log.after : null) as Record<string, any> | null;
      const rawActor =
        log.admin?.email ||
        (typeof afterObj?.actor === 'string' ? afterObj.actor : null) ||
        (typeof afterObj?.actorEmail === 'string' ? afterObj.actorEmail : null) ||
        '';
      const actorEmail = rawActor.toLowerCase().trim();
      const identity = actorEmail
        ? adminByEmail.get(actorEmail)
        : log.adminId
          ? adminById.get(log.adminId)
          : undefined;

      // Only include admin/security/auth activity relevant to admins or security events
      const resolvedEmail = identity?.email || actorEmail || 'system';
      const isAdminActor = Boolean(identity || (actorEmail && isPrimarySuperAdmin(actorEmail)));
      if (!isAdminActor && log.module !== 'security' && log.module !== 'auth') {
        continue;
      }

      const actionUpper = log.action.toUpperCase();
      let cat: ActivityCategory = 'ADMIN_ACTION';
      let status: UnifiedActivityEvent['status'] = 'SUCCESS';

      if (actionUpper.includes('LOGIN') && !actionUpper.includes('LOGOUT')) {
        cat = 'AUTH_LOGIN';
        if (actionUpper.includes('FAIL')) status = 'FAILED';
      } else if (actionUpper.includes('LOGOUT') || actionUpper.includes('REVOKE')) {
        cat = 'AUTH_LOGOUT';
        status = 'INFO';
      } else if (log.module === 'intelligence' || actionUpper.startsWith('AI_')) {
        cat = 'AI_ACTIVITY';
      } else if (log.module === 'security' || actionUpper.includes('BLOCK') || actionUpper.includes('QUARANTINE')) {
        cat = 'SECURITY';
        status = 'WARNING';
      }

      const detailParts: string[] = [];
      if (log.targetType) detailParts.push(log.targetType);
      if (log.targetId) detailParts.push(`#${log.targetId}`);
      if (typeof afterObj?.prompt === 'string') detailParts.push(`Prompt: "${afterObj.prompt}"`);
      if (typeof afterObj?.summary === 'string') detailParts.push(afterObj.summary);
      if (typeof afterObj?.title === 'string') detailParts.push(`Title: "${afterObj.title}"`);
      if (typeof afterObj?.reason === 'string') detailParts.push(`Reason: ${afterObj.reason}`);
      if (typeof afterObj?.status === 'string') detailParts.push(`Status: ${afterObj.status}`);

      events.push({
        id: `audit_${log.id}`,
        adminId: identity?.adminId ?? log.adminId ?? null,
        userId: identity?.userId ?? null,
        actorEmail: resolvedEmail,
        actorName: identity?.name || (resolvedEmail.includes('@') ? resolvedEmail.split('@')[0] : 'System'),
        actorRole: identity?.role || (log.admin?.role ? String(log.admin.role) : 'ADMIN'),
        category: cat,
        action: log.action,
        module: log.module,
        details: detailParts.join(' · ') || `${log.module} operation`,
        ipAddress: log.ipAddress,
        device: log.device,
        status,
        createdAt: log.createdAt.toISOString(),
        rawMeta: afterObj,
      });
    }

    // Map LoginHistory for admin users
    for (const lh of loginHistory) {
      const u = userById.get(lh.userId);
      if (!u) continue;
      const emailLower = u.email.toLowerCase();
      const identity = adminByEmail.get(emailLower);

      events.push({
        id: `login_${lh.id}`,
        adminId: identity?.adminId ?? null,
        userId: lh.userId,
        actorEmail: emailLower,
        actorName: identity?.name || u.name || emailLower.split('@')[0],
        actorRole: identity?.role || 'ADMIN',
        category: 'AUTH_LOGIN',
        action: lh.success ? 'SESSION_LOGIN' : 'SESSION_LOGIN_FAILED',
        module: 'auth',
        details: [
          lh.success ? 'Authenticated session started' : 'Failed authentication attempt',
          lh.browser,
          lh.os,
          lh.city && lh.country ? `${lh.city}, ${lh.country}` : lh.country,
        ]
          .filter(Boolean)
          .join(' · '),
        ipAddress: lh.ipAddress,
        device: lh.device,
        status: lh.success ? 'SUCCESS' : 'FAILED',
        createdAt: lh.createdAt.toISOString(),
      });
    }

    // Map RevokedTokens (Logouts & Revocations) for admin users
    for (const rt of revokedTokens) {
      if (!rt.userId) continue;
      const u = userById.get(rt.userId);
      if (!u) continue;
      const emailLower = u.email.toLowerCase();
      const identity = adminByEmail.get(emailLower);

      events.push({
        id: `revoke_${rt.id}`,
        adminId: identity?.adminId ?? null,
        userId: rt.userId,
        actorEmail: emailLower,
        actorName: identity?.name || u.name || emailLower.split('@')[0],
        actorRole: identity?.role || 'ADMIN',
        category: 'AUTH_LOGOUT',
        action: rt.reason === 'LOGOUT' ? 'SESSION_LOGOUT' : `TOKEN_${rt.reason}`,
        module: 'auth',
        details: `Session invalidated (${rt.reason}) · Expires ${rt.expiresAt.toISOString().slice(0, 10)}`,
        ipAddress: null,
        device: null,
        status: rt.reason === 'LOGOUT' ? 'INFO' : 'WARNING',
        createdAt: rt.createdAt.toISOString(),
      });
    }

    // Map AiToolAuditLog
    for (const ai of aiToolLogs) {
      const emailLower = ai.actorEmail.toLowerCase();
      const identity = adminByEmail.get(emailLower);
      const execResult = (ai.executionResult && typeof ai.executionResult === 'object' ? ai.executionResult : null) as Record<string, any> | null;

      events.push({
        id: `aitool_${ai.id}`,
        adminId: identity?.adminId ?? null,
        userId: identity?.userId ?? null,
        actorEmail: emailLower,
        actorName: identity?.name || emailLower.split('@')[0],
        actorRole: ai.actorRole || identity?.role || 'ADMIN',
        category: 'AI_ACTIVITY',
        action: `AI_TOOL_${ai.toolName.toUpperCase()}`,
        module: 'intelligence',
        details: execResult?.summary || ai.previewSummary || `Tool ${ai.toolName} (${ai.approvalStatus})`,
        ipAddress: null,
        device: ai.source,
        status: ai.success ? 'SUCCESS' : 'FAILED',
        createdAt: ai.createdAt.toISOString(),
        rawMeta: ai.inputParams as Record<string, any> | null,
      });
    }

    // 3. Build Per-Admin Directory Summary (before filtering events)
    const nowMs = Date.now();
    const twentyFourHoursAgo = nowMs - 24 * 60 * 60 * 1000;

    const adminDirectory = Array.from(adminByEmail.values())
      .map((adm) => {
        const admEvents = events.filter((e) => e.actorEmail === adm.email);
        const logins = admEvents.filter((e) => e.category === 'AUTH_LOGIN' && e.status === 'SUCCESS');
        const logouts = admEvents.filter((e) => e.category === 'AUTH_LOGOUT');
        const actions = admEvents.filter((e) => e.category === 'ADMIN_ACTION' || e.category === 'AI_ACTIVITY' || e.category === 'SECURITY');

        const sortedByTime = [...admEvents].sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
        const lastLogin = [...logins].sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        )[0];
        const lastLogout = [...logouts].sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        )[0];

        return {
          adminId: adm.adminId,
          userId: adm.userId,
          email: adm.email,
          name: adm.name,
          role: adm.role,
          totalLogins: logins.length,
          totalLogouts: logouts.length,
          totalActions: actions.length,
          lastLoginAt: lastLogin?.createdAt || null,
          lastLogoutAt: lastLogout?.createdAt || null,
          lastActivityAt: sortedByTime[0]?.createdAt || null,
        };
      })
      .sort((a, b) => (a.adminId ?? 999999) - (b.adminId ?? 999999));

    // 4. Filter events
    let filtered = events;
    if (filterAdminId) {
      const targetId = parseInt(filterAdminId, 10);
      if (!isNaN(targetId)) {
        filtered = filtered.filter((e) => e.adminId === targetId);
      }
    }
    if (filterUserId) {
      const targetUid = parseInt(filterUserId, 10);
      if (!isNaN(targetUid)) {
        filtered = filtered.filter((e) => e.userId === targetUid);
      }
    }
    if (filterEmail) {
      filtered = filtered.filter((e) => e.actorEmail === filterEmail);
    }
    if (category !== 'ALL') {
      filtered = filtered.filter((e) => e.category === category);
    }
    if (q) {
      filtered = filtered.filter(
        (e) =>
          e.actorEmail.toLowerCase().includes(q) ||
          e.actorName.toLowerCase().includes(q) ||
          e.action.toLowerCase().includes(q) ||
          e.details.toLowerCase().includes(q) ||
          (e.ipAddress && e.ipAddress.toLowerCase().includes(q)) ||
          String(e.adminId ?? '').includes(q) ||
          String(e.userId ?? '').includes(q)
      );
    }

    // 5. Sort events (supports sorting by Admin ID, User ID, or Timestamp)
    filtered.sort((a, b) => {
      switch (sortBy) {
        case 'oldest':
          return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
        case 'adminId_asc': {
          const diff = (a.adminId ?? 999999) - (b.adminId ?? 999999);
          return diff !== 0 ? diff : new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        }
        case 'adminId_desc': {
          const diff = (b.adminId ?? -1) - (a.adminId ?? -1);
          return diff !== 0 ? diff : new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        }
        case 'userId_asc': {
          const diff = (a.userId ?? 999999) - (b.userId ?? 999999);
          return diff !== 0 ? diff : new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        }
        case 'userId_desc': {
          const diff = (b.userId ?? -1) - (a.userId ?? -1);
          return diff !== 0 ? diff : new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        }
        case 'newest':
        default:
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
    });

    // CSV Export
    if (format === 'csv') {
      const header = 'Timestamp,Admin ID,User ID,Email,Role,Category,Action,Module,Details,IP Address,Device,Status\n';
      const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const rows = filtered.slice(0, 1000).map((e) =>
        [
          esc(e.createdAt),
          esc(e.adminId ?? ''),
          esc(e.userId ?? ''),
          esc(e.actorEmail),
          esc(e.actorRole),
          esc(e.category),
          esc(e.action),
          esc(e.module),
          esc(e.details),
          esc(e.ipAddress ?? ''),
          esc(e.device ?? ''),
          esc(e.status),
        ].join(',')
      );
      return new NextResponse(header + rows.join('\n'), {
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="tapfolio-admin-activity-${new Date().toISOString().slice(0, 10)}.csv"`,
        },
      });
    }

    const metrics = {
      totalAdmins: adminDirectory.length,
      logins24h: events.filter(
        (e) => e.category === 'AUTH_LOGIN' && new Date(e.createdAt).getTime() >= twentyFourHoursAgo
      ).length,
      logouts24h: events.filter(
        (e) => e.category === 'AUTH_LOGOUT' && new Date(e.createdAt).getTime() >= twentyFourHoursAgo
      ).length,
      totalEvents: filtered.length,
    };

    return NextResponse.json({
      success: true,
      metrics,
      adminDirectory,
      events: filtered.slice(0, 250),
    });
  } catch (err: any) {
    console.error('[ADMIN_ACTIVITY_API] Error:', err);
    return NextResponse.json(
      { error: 'Failed to load admin security activity.' },
      { status: 500 }
    );
  }
}
