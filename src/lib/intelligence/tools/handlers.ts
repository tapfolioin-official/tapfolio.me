import { z } from 'zod';
import prisma from '@/lib/db';
import { AdminUserContext } from '@/lib/admin-auth';
import { revokeAllUserSessions } from '@/lib/session-revocation';
import { blockIp } from '@/lib/security-monitor';
import { RegisteredTool } from './registry';

export const TAPFOLIO_TOOLS: RegisteredTool[] = [
  // =========================================================================
  // LEVEL 1 — READ-ONLY INTELLIGENCE TOOLS
  // =========================================================================
  {
    name: 'get_platform_overview',
    description:
      'Retrieve verified real-time Tapfolio platform overview metrics from PostgreSQL: total users, active profiles, NFC cards, total taps, open support tickets, and active UEBA security alerts.',
    requiredModule: 'overview',
    approvalLevel: 1,
    readOnly: true,
    schema: z.object({}),
    jsonParameters: { type: 'object', properties: {}, required: [] },
    execute: async () => {
      const now = new Date();
      const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

      const [
        totalUsers,
        usersToday,
        usersThisMonth,
        totalProfiles,
        premiumProfiles,
        totalCards,
        activeCards,
        tapAgg,
        openTickets,
        activeAlerts,
      ] = await Promise.all([
        prisma.user.count(),
        prisma.user.count({ where: { createdAt: { gte: todayStart } } }),
        prisma.user.count({ where: { createdAt: { gte: monthStart } } }),
        prisma.profile.count(),
        prisma.profile.count({ where: { isPremium: true } }),
        prisma.card.count(),
        prisma.card.count({ where: { isActive: true } }),
        prisma.profile.aggregate({ _sum: { tapCount: true } }),
        prisma.supportTicket.count({ where: { status: 'OPEN' } }),
        prisma.securityAlert.count({ where: { status: { in: ['NEW', 'INVESTIGATING'] } } }),
      ]);

      const totalTaps = tapAgg._sum.tapCount || 0;

      return {
        success: true,
        summary: `Platform overview retrieved: ${totalUsers} total users (${usersThisMonth} this month, ${usersToday} today), ${totalProfiles} profiles, ${totalCards} NFC cards (${activeCards} active), ${totalTaps} total taps, ${openTickets} open support tickets, and ${activeAlerts} active security alerts.`,
        data: {
          totalUsers,
          usersToday,
          usersThisMonth,
          totalProfiles,
          premiumProfiles,
          totalCards,
          activeCards,
          totalTaps,
          openTickets,
          activeAlerts,
        },
        structured: {
          title: 'Tapfolio Ecosystem Overview',
          source: 'PostgreSQL (User, Profile, Card, SupportTicket, SecurityAlert)',
          dateRange: `As of ${now.toISOString()}`,
          metrics: [
            { label: 'Total Users', value: totalUsers, delta: `+${usersToday} today`, tone: 'positive' },
            { label: 'This Month Signups', value: usersThisMonth, tone: 'neutral' },
            { label: 'NFC Cards (Active)', value: `${activeCards} / ${totalCards}`, tone: 'neutral' },
            { label: 'Total Profile Taps', value: totalTaps, tone: 'positive' },
            { label: 'Open Support Tickets', value: openTickets, tone: openTickets > 0 ? 'warning' : 'positive' },
            { label: 'Active Security Alerts', value: activeAlerts, tone: activeAlerts > 0 ? 'danger' : 'positive' },
          ],
          links: [
            { label: 'Admin Dashboard', href: '/admin/dashboard' },
            { label: 'Users Directory', href: '/admin/users' },
            { label: 'Security Center', href: '/admin/security' },
          ],
        },
      };
    },
  },

  {
    name: 'get_user_statistics',
    description:
      'Retrieve detailed user registration, profile completion, premium subscription, and recent activity statistics for daily, weekly, or monthly windows.',
    requiredModule: 'platform',
    approvalLevel: 1,
    readOnly: true,
    schema: z.object({
      window: z.enum(['today', 'week', 'month', 'all']).optional().default('month'),
    }),
    jsonParameters: {
      type: 'object',
      properties: {
        window: { type: 'string', enum: ['today', 'week', 'month', 'all'] },
      },
    },
    execute: async (params) => {
      const now = new Date();
      const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
      const prevMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);

      const [
        totalUsers,
        todayCount,
        weekCount,
        monthCount,
        prevMonthCount,
        incompleteProfiles,
        premiumUsers,
        highRiskUsers,
        recentUsers,
      ] = await Promise.all([
        prisma.user.count(),
        prisma.user.count({ where: { createdAt: { gte: todayStart } } }),
        prisma.user.count({ where: { createdAt: { gte: weekAgo } } }),
        prisma.user.count({ where: { createdAt: { gte: monthStart } } }),
        prisma.user.count({ where: { createdAt: { gte: prevMonthStart, lt: monthStart } } }),
        prisma.user.count({ where: { profileReady: false } }),
        prisma.profile.count({ where: { isPremium: true } }),
        prisma.userRiskProfile.count({ where: { riskLevel: { in: ['HIGH', 'CRITICAL'] } } }),
        prisma.user.findMany({
          take: 10,
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            name: true,
            email: true,
            profileReady: true,
            createdAt: true,
            profile: { select: { username: true, tapCount: true, isPremium: true } },
          },
        }),
      ]);

      const growthPct =
        prevMonthCount > 0 ? Number((((monthCount - prevMonthCount) / prevMonthCount) * 100).toFixed(1)) : 0;

      return {
        success: true,
        summary: `User statistics (${params.window}): ${totalUsers} total users, ${monthCount} registered this month (${growthPct >= 0 ? '+' : ''}${growthPct}% vs last month ${prevMonthCount}), ${weekCount} in last 7 days, ${todayCount} today, ${incompleteProfiles} incomplete profiles.`,
        data: {
          totalUsers,
          todayCount,
          weekCount,
          monthCount,
          prevMonthCount,
          growthPct,
          incompleteProfiles,
          premiumUsers,
          highRiskUsers,
          recentUsers,
        },
        structured: {
          title: 'User Growth & Account Statistics',
          source: 'PostgreSQL (User, Profile, UserRiskProfile)',
          dateRange: `${monthStart.toISOString().slice(0, 10)} to ${now.toISOString().slice(0, 10)}`,
          metrics: [
            { label: 'Total Users', value: totalUsers },
            { label: 'This Month', value: monthCount, delta: `${growthPct >= 0 ? '+' : ''}${growthPct}% vs prev`, tone: growthPct >= 0 ? 'positive' : 'warning' },
            { label: 'Last 7 Days', value: weekCount },
            { label: 'Today', value: todayCount },
            { label: 'Incomplete Profiles', value: incompleteProfiles, tone: incompleteProfiles > 0 ? 'warning' : 'positive' },
            { label: 'Premium Profiles', value: premiumUsers, tone: 'positive' },
          ],
          table: {
            columns: ['ID', 'Name', 'Email', 'Username', 'Profile Ready', 'Joined'],
            rows: recentUsers.map((u) => [
              u.id,
              u.name,
              u.email,
              u.profile?.username || '—',
              u.profileReady ? 'Ready' : 'Incomplete',
              u.createdAt.toISOString().slice(0, 10),
            ]),
          },
          links: [{ label: 'Open Users Management', href: '/admin/users' }],
        },
      };
    },
  },

  {
    name: 'search_users',
    description:
      'Search Tapfolio users by name, email, username, or filter by incomplete profiles / inactive status.',
    requiredModule: 'platform',
    approvalLevel: 1,
    readOnly: true,
    schema: z.object({
      query: z.string().optional().default(''),
      incompleteOnly: z.boolean().optional().default(false),
      limit: z.number().int().min(1).max(25).optional().default(10),
    }),
    jsonParameters: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        incompleteOnly: { type: 'boolean' },
        limit: { type: 'number' },
      },
    },
    execute: async (params) => {
      const q = (params.query || '').trim();
      const where: any = {};
      if (params.incompleteOnly) {
        where.profileReady = false;
      }
      if (q) {
        where.OR = [
          { name: { contains: q, mode: 'insensitive' } },
          { email: { contains: q, mode: 'insensitive' } },
          { profile: { username: { contains: q, mode: 'insensitive' } } },
        ];
      }

      const users = await prisma.user.findMany({
        where,
        take: params.limit,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          name: true,
          email: true,
          profileReady: true,
          connectionCount: true,
          createdAt: true,
          profile: {
            select: {
              username: true,
              tapCount: true,
              isPremium: true,
              location: true,
            },
          },
        },
      });

      return {
        success: true,
        summary: `Found ${users.length} matching user(s)${q ? ` for "${q}"` : ''}${params.incompleteOnly ? ' (incomplete profiles)' : ''}.`,
        data: { users },
        structured: {
          title: q ? `User Search: "${q}"` : 'User Directory Results',
          source: 'PostgreSQL (User, Profile)',
          table: {
            columns: ['ID', 'Name', 'Email', 'Username', 'Taps', 'Status'],
            rows: users.map((u) => [
              u.id,
              u.name,
              u.email,
              u.profile?.username || '—',
              u.profile?.tapCount ?? 0,
              u.profileReady ? 'Ready' : 'Incomplete',
            ]),
          },
          links: users[0]
            ? [{ label: `Inspect User #${users[0].id}`, href: `/admin/users/${users[0].id}` }]
            : [{ label: 'Users Directory', href: '/admin/users' }],
        },
      };
    },
  },

  {
    name: 'get_user_details',
    description:
      'Retrieve comprehensive non-secret account, profile, NFC card, recent login, and risk profile details for a specific user ID or email.',
    requiredModule: 'platform',
    approvalLevel: 1,
    readOnly: true,
    schema: z.object({
      userId: z.number().int().positive().optional(),
      email: z.string().email().optional(),
    }),
    jsonParameters: {
      type: 'object',
      properties: {
        userId: { type: 'number' },
        email: { type: 'string' },
      },
    },
    execute: async (params) => {
      if (!params.userId && !params.email) {
        return { success: false, summary: 'userId or email is required.', data: {}, error: 'Missing identifier' };
      }

      const user = await prisma.user.findUnique({
        where: params.userId ? { id: params.userId } : { email: params.email!.toLowerCase() },
        select: {
          id: true,
          name: true,
          email: true,
          profileReady: true,
          connectionCount: true,
          tokenVersion: true,
          createdAt: true,
          profile: {
            select: {
              username: true,
              tagline: true,
              location: true,
              isPremium: true,
              tapCount: true,
              isOnline: true,
            },
          },
          cards: {
            select: { id: true, name: true, title: true, isActive: true, views: true, scans: true },
          },
          riskProfile: {
            select: { riskScore: true, riskLevel: true, anomalyCount: true, failedLogins24h: true, activeRestrictions: true },
          },
        },
      });

      if (!user) {
        return { success: false, summary: 'User not found.', data: {}, error: 'USER_NOT_FOUND' };
      }

      const recentLogins = await prisma.loginHistory.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: { ipAddress: true, country: true, city: true, device: true, success: true, createdAt: true },
      });

      return {
        success: true,
        summary: `User #${user.id} (${user.email}): profile ${user.profileReady ? 'ready' : 'incomplete'}, ${user.cards.length} NFC card(s), risk level ${user.riskProfile?.riskLevel || 'LOW'}.`,
        data: { user, recentLogins },
        structured: {
          title: `Account Overview: ${user.name} (#${user.id})`,
          source: 'PostgreSQL (User, Profile, Card, UserRiskProfile, LoginHistory)',
          metrics: [
            { label: 'Profile Status', value: user.profileReady ? 'Ready' : 'Incomplete', tone: user.profileReady ? 'positive' : 'warning' },
            { label: 'NFC Cards', value: user.cards.length },
            { label: 'Total Taps', value: user.profile?.tapCount ?? 0 },
            { label: 'Risk Score', value: `${user.riskProfile?.riskScore ?? 10}/100 (${user.riskProfile?.riskLevel || 'LOW'})`, tone: user.riskProfile?.riskLevel === 'HIGH' || user.riskProfile?.riskLevel === 'CRITICAL' ? 'danger' : 'positive' },
          ],
          links: [{ label: `Open User #${user.id} Page`, href: `/admin/users/${user.id}` }],
        },
      };
    },
  },

  {
    name: 'get_nfc_statistics',
    description:
      'Retrieve verified NFC digital card statistics: total cards, active cards, total views/scans, profile tap counts, and top active cards.',
    requiredModule: 'platform',
    approvalLevel: 1,
    readOnly: true,
    schema: z.object({}),
    jsonParameters: { type: 'object', properties: {}, required: [] },
    execute: async () => {
      const [totalCards, activeCards, cardAgg, topCards, totalProfiles] = await Promise.all([
        prisma.card.count(),
        prisma.card.count({ where: { isActive: true } }),
        prisma.card.aggregate({ _sum: { views: true, scans: true } }),
        prisma.card.findMany({
          take: 8,
          orderBy: { scans: 'desc' },
          select: { id: true, name: true, title: true, isActive: true, views: true, scans: true, userId: true },
        }),
        prisma.profile.count(),
      ]);

      const totalViews = cardAgg._sum.views || 0;
      const totalScans = cardAgg._sum.scans || 0;

      return {
        success: true,
        summary: `NFC statistics: ${totalCards} cards (${activeCards} active), ${totalScans} total NFC/QR scans, ${totalViews} card views across ${totalProfiles} profiles.`,
        data: { totalCards, activeCards, totalViews, totalScans, topCards },
        structured: {
          title: 'NFC & Digital Identity Statistics',
          source: 'PostgreSQL (Card, Profile)',
          metrics: [
            { label: 'Total NFC Cards', value: totalCards },
            { label: 'Active Cards', value: activeCards, tone: 'positive' },
            { label: 'Total Scans', value: totalScans, tone: 'positive' },
            { label: 'Total Views', value: totalViews },
          ],
          table: {
            columns: ['Card Name', 'Title', 'Active', 'Scans', 'Views'],
            rows: topCards.map((c) => [c.name, c.title, c.isActive ? 'Yes' : 'No', c.scans, c.views]),
          },
          links: [
            { label: 'NFC Management', href: '/admin/nfc' },
            { label: 'Portfolios', href: '/admin/portfolios' },
          ],
        },
      };
    },
  },

  {
    name: 'get_game_submissions',
    description:
      'Check Tapfolio Games submissions and review queue status.',
    requiredModule: 'overview',
    approvalLevel: 1,
    readOnly: true,
    schema: z.object({}),
    jsonParameters: { type: 'object', properties: {}, required: [] },
    execute: async () => {
      return {
        success: true,
        summary:
          'Tapfolio Games backend models (Game / GameSubmission) are not yet provisioned in prisma/schema.prisma. No submissions exist in the database.',
        data: {
          provisioned: false,
          pendingCount: 0,
          approvedCount: 0,
          rejectedCount: 0,
        },
        structured: {
          title: 'Tapfolio Games Integration Status',
          source: 'Verified Schema Check (prisma/schema.prisma)',
          summary:
            'The Tapfolio Games database tables and submission endpoints have not been provisioned in this repository yet. Zero fabricated submissions are returned.',
          metrics: [
            { label: 'Module Status', value: 'Not Provisioned', tone: 'warning' },
            { label: 'Pending Reviews', value: 0 },
          ],
        },
      };
    },
  },

  {
    name: 'get_security_events',
    description:
      'Retrieve recent UEBA security alerts, raw security events, and blocked IP entries from PostgreSQL.',
    requiredModule: 'security',
    approvalLevel: 1,
    readOnly: true,
    schema: z.object({
      severity: z.enum(['ALL', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).optional().default('ALL'),
      limit: z.number().int().min(1).max(30).optional().default(12),
    }),
    jsonParameters: {
      type: 'object',
      properties: {
        severity: { type: 'string', enum: ['ALL', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] },
        limit: { type: 'number' },
      },
    },
    execute: async (params) => {
      const where = params.severity !== 'ALL' ? { severity: params.severity } : {};
      const [events, alerts, blockedIps] = await Promise.all([
        prisma.securityEvent.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          take: params.limit,
          select: { id: true, eventType: true, severity: true, ipAddress: true, path: true, detail: true, riskScore: true, createdAt: true },
        }),
        prisma.securityAlert.findMany({
          where: { status: { in: ['NEW', 'INVESTIGATING'] } },
          orderBy: { riskScore: 'desc' },
          take: 10,
          select: { id: true, title: true, category: true, severity: true, riskScore: true, status: true, ipAddress: true, createdAt: true },
        }),
        prisma.blockedIp.count(),
      ]);

      return {
        success: true,
        summary: `Security telemetry: ${alerts.length} open UEBA alert(s), ${events.length} recent security event(s), ${blockedIps} blocked IP(s).`,
        data: { events, alerts, blockedIps },
        structured: {
          title: 'Security & UEBA Telemetry',
          source: 'PostgreSQL (SecurityEvent, SecurityAlert, BlockedIp)',
          metrics: [
            { label: 'Open Alerts', value: alerts.length, tone: alerts.length > 0 ? 'danger' : 'positive' },
            { label: 'Recent Events', value: events.length },
            { label: 'Blocked IPs', value: blockedIps, tone: 'warning' },
          ],
          table: {
            columns: ['Type', 'Severity', 'IP', 'Path', 'Time'],
            rows: events.slice(0, 8).map((e) => [
              e.eventType,
              e.severity,
              e.ipAddress || '—',
              e.path || '—',
              e.createdAt.toISOString().slice(0, 19).replace('T', ' '),
            ]),
          },
          links: [
            { label: 'Security & UEBA Center', href: '/admin/security' },
            { label: 'Activity Logs', href: '/admin/logs' },
          ],
        },
      };
    },
  },

  {
    name: 'get_system_health',
    description:
      'Check live PostgreSQL database connectivity/latency, recent error metrics, and platform monitoring configuration.',
    requiredModule: 'overview',
    approvalLevel: 1,
    readOnly: true,
    schema: z.object({}),
    jsonParameters: { type: 'object', properties: {}, required: [] },
    execute: async () => {
      const start = Date.now();
      await prisma.$queryRaw`SELECT 1`;
      const dbLatencyMs = Date.now() - start;

      const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
      const [recentSecurityEvents, openAlerts, uebaConfig] = await Promise.all([
        prisma.securityEvent.count({ where: { createdAt: { gte: oneHourAgo } } }),
        prisma.securityAlert.count({ where: { status: 'NEW' } }),
        prisma.monitoringConfiguration.findUnique({ where: { configKey: 'UEBA_SETTINGS' } }),
      ]);

      return {
        success: true,
        summary: `System healthy: Neon PostgreSQL responded in ${dbLatencyMs}ms. ${recentSecurityEvents} security events in the last hour, ${openAlerts} new alerts.`,
        data: { dbLatencyMs, recentSecurityEvents, openAlerts, hasUebaConfig: Boolean(uebaConfig) },
        structured: {
          title: 'System Health & Diagnostics',
          source: 'PostgreSQL Health Ping & SecurityEvent',
          metrics: [
            { label: 'PostgreSQL Latency', value: `${dbLatencyMs} ms`, tone: dbLatencyMs < 500 ? 'positive' : 'warning' },
            { label: 'Events (Last 1h)', value: recentSecurityEvents },
            { label: 'New Alerts', value: openAlerts, tone: openAlerts > 0 ? 'warning' : 'positive' },
            { label: 'UEBA Config', value: uebaConfig ? 'Active' : 'Default', tone: 'positive' },
          ],
          links: [{ label: 'Control Center', href: '/admin/control-center' }],
        },
      };
    },
  },

  {
    name: 'get_revenue_statistics',
    description:
      'Retrieve verified premium subscriber counts and estimated monthly recurring revenue metrics.',
    requiredModule: 'revenue',
    approvalLevel: 1,
    readOnly: true,
    schema: z.object({}),
    jsonParameters: { type: 'object', properties: {}, required: [] },
    execute: async () => {
      const [totalUsers, premiumProfiles] = await Promise.all([
        prisma.user.count(),
        prisma.profile.count({ where: { isPremium: true } }),
      ]);
      const conversionRate = totalUsers > 0 ? Number(((premiumProfiles / totalUsers) * 100).toFixed(2)) : 0;

      return {
        success: true,
        summary: `Verified subscriber telemetry: ${premiumProfiles} premium profile(s) out of ${totalUsers} total users (${conversionRate}% conversion).`,
        data: { totalUsers, premiumProfiles, conversionRate },
        structured: {
          title: 'Subscription & Revenue Overview',
          source: 'PostgreSQL (User, Profile.isPremium)',
          metrics: [
            { label: 'Premium Profiles', value: premiumProfiles, tone: 'positive' },
            { label: 'Total Users', value: totalUsers },
            { label: 'Conversion Rate', value: `${conversionRate}%` },
          ],
          links: [{ label: 'Revenue & Subscriptions', href: '/admin/revenue' }],
        },
      };
    },
  },

  {
    name: 'get_support_tickets',
    description:
      'Search and summarize customer support tickets from PostgreSQL.',
    requiredModule: 'support',
    approvalLevel: 1,
    readOnly: true,
    schema: z.object({
      status: z.enum(['ALL', 'OPEN', 'PENDING', 'RESOLVED', 'CLOSED']).optional().default('ALL'),
      limit: z.number().int().min(1).max(25).optional().default(10),
    }),
    jsonParameters: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: ['ALL', 'OPEN', 'PENDING', 'RESOLVED', 'CLOSED'] },
        limit: { type: 'number' },
      },
    },
    execute: async (params) => {
      const where = params.status !== 'ALL' ? { status: params.status as any } : {};
      const [tickets, open, pending, resolved] = await Promise.all([
        prisma.supportTicket.findMany({ where, orderBy: { createdAt: 'desc' }, take: params.limit }),
        prisma.supportTicket.count({ where: { status: 'OPEN' } }),
        prisma.supportTicket.count({ where: { status: 'PENDING' } }),
        prisma.supportTicket.count({ where: { status: 'RESOLVED' } }),
      ]);

      return {
        success: true,
        summary: `Support queue: ${open} open, ${pending} pending, ${resolved} resolved. Showing ${tickets.length} ticket(s).`,
        data: { tickets, counts: { open, pending, resolved } },
        structured: {
          title: 'Customer Support Tickets',
          source: 'PostgreSQL (SupportTicket)',
          metrics: [
            { label: 'Open', value: open, tone: open > 0 ? 'warning' : 'positive' },
            { label: 'Pending', value: pending },
            { label: 'Resolved', value: resolved, tone: 'positive' },
          ],
          table: {
            columns: ['ID', 'Email', 'Subject', 'Status', 'Created'],
            rows: tickets.map((t) => [t.id, t.email, t.subject, t.status, t.createdAt.toISOString().slice(0, 10)]),
          },
          links: [{ label: 'Support Desk', href: '/admin/support' }],
        },
      };
    },
  },

  {
    name: 'generate_analytics_report',
    description:
      'Generate a verified daily, weekly, monthly, or custom date-range platform performance report comparing current vs previous period.',
    requiredModule: 'analytics',
    approvalLevel: 1,
    readOnly: true,
    schema: z.object({
      period: z.enum(['daily', 'weekly', 'monthly']).optional().default('monthly'),
    }),
    jsonParameters: {
      type: 'object',
      properties: {
        period: { type: 'string', enum: ['daily', 'weekly', 'monthly'] },
      },
    },
    execute: async (params) => {
      const now = new Date();
      const days = params.period === 'daily' ? 1 : params.period === 'weekly' ? 7 : 30;
      const start = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
      const prevStart = new Date(start.getTime() - days * 24 * 60 * 60 * 1000);

      const [newUsers, prevUsers, newCards, securityEvents, openTickets] = await Promise.all([
        prisma.user.count({ where: { createdAt: { gte: start } } }),
        prisma.user.count({ where: { createdAt: { gte: prevStart, lt: start } } }),
        prisma.card.count({ where: { createdAt: { gte: start } } }),
        prisma.securityEvent.count({ where: { createdAt: { gte: start } } }),
        prisma.supportTicket.count({ where: { status: 'OPEN' } }),
      ]);

      const growthPct = prevUsers > 0 ? Number((((newUsers - prevUsers) / prevUsers) * 100).toFixed(1)) : 0;

      return {
        success: true,
        summary: `${params.period.toUpperCase()} Report (${start.toISOString().slice(0, 10)} to ${now.toISOString().slice(0, 10)}): ${newUsers} new users (${growthPct >= 0 ? '+' : ''}${growthPct}% vs prior ${days}d), ${newCards} new NFC cards, ${securityEvents} security events, ${openTickets} open tickets.`,
        data: { period: params.period, start: start.toISOString(), end: now.toISOString(), newUsers, prevUsers, growthPct, newCards, securityEvents, openTickets },
        structured: {
          title: `Platform Performance Report (${params.period})`,
          source: 'PostgreSQL (User, Card, SecurityEvent, SupportTicket)',
          dateRange: `${start.toISOString().slice(0, 10)} → ${now.toISOString().slice(0, 10)}`,
          metrics: [
            { label: 'New Users', value: newUsers, delta: `${growthPct >= 0 ? '+' : ''}${growthPct}% vs prev`, tone: growthPct >= 0 ? 'positive' : 'warning' },
            { label: 'Prior Period Users', value: prevUsers },
            { label: 'New NFC Cards', value: newCards },
            { label: 'Security Events', value: securityEvents },
          ],
          links: [{ label: 'Analytics Hub', href: '/admin/analytics' }],
        },
      };
    },
  },

  // =========================================================================
  // LEVEL 2 — REVERSIBLE CHANGES (PREVIEW + CONFIRMATION REQUIRED)
  // =========================================================================
  {
    name: 'update_support_ticket_status',
    description:
      'Update the status of an existing customer support ticket (OPEN, PENDING, RESOLVED, CLOSED). Requires administrator confirmation.',
    requiredModule: 'support',
    approvalLevel: 2,
    readOnly: false,
    schema: z.object({
      ticketId: z.number().int().positive(),
      status: z.enum(['OPEN', 'PENDING', 'RESOLVED', 'CLOSED']),
    }),
    jsonParameters: {
      type: 'object',
      properties: {
        ticketId: { type: 'number' },
        status: { type: 'string', enum: ['OPEN', 'PENDING', 'RESOLVED', 'CLOSED'] },
      },
      required: ['ticketId', 'status'],
    },
    buildPreview: async (params) =>
      `Transition Support Ticket #${params.ticketId} status to ${params.status}.`,
    execute: async (params, admin) => {
      const updated = await prisma.supportTicket.update({
        where: { id: params.ticketId },
        data: { status: params.status },
      });
      await prisma.auditLog.create({
        data: {
          adminId: admin.id > 0 ? admin.id : undefined,
          action: 'AI_UPDATE_SUPPORT_TICKET',
          module: 'support',
          targetId: String(params.ticketId),
          targetType: 'SupportTicket',
          after: { status: params.status, actor: admin.email } as any,
        },
      });
      return {
        success: true,
        summary: `Support Ticket #${updated.id} updated to ${updated.status}.`,
        data: { ticket: updated },
      };
    },
  },

  // =========================================================================
  // LEVEL 3 — SENSITIVE OPERATIONS (EXPLICIT APPROVAL + ELEVATED RBAC)
  // =========================================================================
  {
    name: 'revoke_user_sessions',
    description:
      'Revoke all active JWT sessions for a user by incrementing tokenVersion and terminating active session records. Requires explicit approval.',
    requiredModule: 'security',
    approvalLevel: 3,
    readOnly: false,
    schema: z.object({
      userId: z.number().int().positive(),
      reason: z.string().min(3).max(200),
    }),
    jsonParameters: {
      type: 'object',
      properties: {
        userId: { type: 'number' },
        reason: { type: 'string' },
      },
      required: ['userId', 'reason'],
    },
    buildPreview: async (params) =>
      `Revoke ALL active sessions for User #${params.userId}. Reason: "${params.reason}". User will be required to re-authenticate.`,
    execute: async (params, admin) => {
      await revokeAllUserSessions(params.userId);
      await prisma.auditLog.create({
        data: {
          adminId: admin.id > 0 ? admin.id : undefined,
          action: 'AI_REVOKE_USER_SESSIONS',
          module: 'security',
          targetId: String(params.userId),
          targetType: 'User',
          after: { reason: params.reason, actor: admin.email } as any,
        },
      });
      return {
        success: true,
        summary: `All active sessions revoked for User #${params.userId}.`,
        data: { userId: params.userId, revoked: true },
      };
    },
  },

  {
    name: 'suspend_user_access',
    description:
      'Suspend a user account by revoking all active sessions and placing a SUSPENDED restriction flag on their UserRiskProfile. Requires explicit approval and Super Admin or Security/Platform authorization.',
    requiredModule: 'platform',
    requiresSuperAdmin: true,
    approvalLevel: 3,
    readOnly: false,
    schema: z.object({
      userId: z.number().int().positive(),
      reason: z.string().min(5).max(300),
    }),
    jsonParameters: {
      type: 'object',
      properties: {
        userId: { type: 'number' },
        reason: { type: 'string' },
      },
      required: ['userId', 'reason'],
    },
    buildPreview: async (params) =>
      `SENSITIVE ACTION: Suspend User #${params.userId} (revoke all sessions + flag account SUSPENDED). Reason: "${params.reason}".`,
    execute: async (params, admin) => {
      await revokeAllUserSessions(params.userId);
      await prisma.userRiskProfile.upsert({
        where: { userId: params.userId },
        update: {
          riskLevel: 'CRITICAL',
          activeRestrictions: { suspended: true, reason: params.reason, suspendedBy: admin.email, suspendedAt: new Date().toISOString() },
        },
        create: {
          userId: params.userId,
          riskScore: 95,
          riskLevel: 'CRITICAL',
          activeRestrictions: { suspended: true, reason: params.reason, suspendedBy: admin.email, suspendedAt: new Date().toISOString() },
        },
      });
      await prisma.auditLog.create({
        data: {
          adminId: admin.id > 0 ? admin.id : undefined,
          action: 'AI_SUSPEND_USER',
          module: 'platform',
          targetId: String(params.userId),
          targetType: 'User',
          after: { reason: params.reason, actor: admin.email } as any,
        },
      });
      return {
        success: true,
        summary: `User #${params.userId} suspended and all active sessions revoked.`,
        data: { userId: params.userId, suspended: true },
      };
    },
  },

  {
    name: 'block_malicious_ip',
    description:
      'Place a temporary IP quarantine block in the firewall blocklist. Requires explicit approval.',
    requiredModule: 'security',
    approvalLevel: 3,
    readOnly: false,
    schema: z.object({
      ipAddress: z.string().min(7).max(64),
      reason: z.string().min(5).max(200),
      durationHours: z.number().int().min(1).max(720).optional().default(24),
    }),
    jsonParameters: {
      type: 'object',
      properties: {
        ipAddress: { type: 'string' },
        reason: { type: 'string' },
        durationHours: { type: 'number' },
      },
      required: ['ipAddress', 'reason'],
    },
    buildPreview: async (params) =>
      `Quarantine IP ${params.ipAddress} for ${params.durationHours}h. Reason: "${params.reason}".`,
    execute: async (params, admin) => {
      blockIp(params.ipAddress, params.reason, admin.email, params.durationHours);
      const expiresAt = new Date(Date.now() + params.durationHours * 60 * 60 * 1000);
      await prisma.blockedIp.upsert({
        where: { ipAddress: params.ipAddress },
        update: { reason: params.reason, blockedBy: admin.email, expiresAt },
        create: { ipAddress: params.ipAddress, reason: params.reason, blockedBy: admin.email, expiresAt },
      });
      await prisma.auditLog.create({
        data: {
          adminId: admin.id > 0 ? admin.id : undefined,
          action: 'AI_BLOCK_IP',
          module: 'security',
          targetId: params.ipAddress,
          targetType: 'BlockedIp',
          after: { reason: params.reason, durationHours: params.durationHours, actor: admin.email } as any,
        },
      });
      return {
        success: true,
        summary: `IP ${params.ipAddress} quarantined for ${params.durationHours}h.`,
        data: { ipAddress: params.ipAddress, expiresAt: expiresAt.toISOString() },
      };
    },
  },
  {
    name: 'get_blog_statistics',
    description:
      'Retrieve Tapfolio blog post counts (published, draft, scheduled, pending review, archived), total views, and recent published articles.',
    requiredModule: 'content',
    approvalLevel: 1,
    readOnly: true,
    schema: z.object({}),
    jsonParameters: { type: 'object', properties: {} },
    execute: async () => {
      const [total, published, draft, scheduled, pendingReview, viewsAgg, recentPosts] = await Promise.all([
        prisma.blogPost.count(),
        prisma.blogPost.count({ where: { status: 'PUBLISHED' } }),
        prisma.blogPost.count({ where: { status: 'DRAFT' } }),
        prisma.blogPost.count({ where: { status: 'SCHEDULED' } }),
        prisma.blogPost.count({ where: { status: 'PENDING_REVIEW' } }),
        prisma.blogPost.aggregate({ _sum: { views: true } }),
        prisma.blogPost.findMany({
          where: { status: 'PUBLISHED' },
          orderBy: { publishedAt: 'desc' },
          take: 5,
          select: { title: true, slug: true, views: true, publishedAt: true },
        }),
      ]);

      const totalViews = viewsAgg._sum.views || 0;

      return {
        success: true,
        summary: `Blog statistics: ${published} published articles (${total} total, ${draft} drafts, ${scheduled} scheduled, ${pendingReview} pending review, ${totalViews} total views).`,
        data: { total, published, draft, scheduled, pendingReview, totalViews, recentPosts },
        structured: {
          title: 'Tapfolio Blog Statistics',
          source: 'PostgreSQL (BlogPost)',
          metrics: [
            { label: 'Published Blogs', value: published, tone: 'positive' },
            { label: 'Drafts', value: draft },
            { label: 'Total Articles', value: total },
            { label: 'Total Views', value: totalViews },
          ],
          table:
            recentPosts.length > 0
              ? {
                  columns: ['Title', 'Slug', 'Views', 'Published'],
                  rows: recentPosts.map((p) => [
                    p.title,
                    p.slug,
                    p.views,
                    p.publishedAt ? p.publishedAt.toISOString().slice(0, 10) : '—',
                  ]),
                }
              : undefined,
          links: [{ label: 'Blog Dashboard', href: '/admin/content/blog' }],
        },
      };
    },
  },
];

export function findRegisteredTool(name: string): RegisteredTool | undefined {
  return TAPFOLIO_TOOLS.find((t) => t.name === name);
}
