import { NextRequest } from 'next/server';
import prisma from '@/lib/db';
import { verifyJWT } from '@/lib/auth';
import { AdminRole } from '@prisma/client';

export const PRIMARY_SUPER_ADMIN_EMAILS: string[] = Array.from(
  new Set(
    [
      'nibrasulhaqqamini@gmail.com',
      'tapfolio.in@gmail.com',
      ...(process.env.ADMIN_EMAIL ? [process.env.ADMIN_EMAIL.trim().toLowerCase()] : []),
    ].map((e) => e.trim().toLowerCase())
  )
);

export const ADMIN_MODULES = [
  {
    id: 'overview',
    label: 'Overview & Tapfolio Intelligence AI',
    desc: 'Dashboard, Live Activity, and Tapfolio Intelligence AI Operations Assistant',
  },
  {
    id: 'platform',
    label: 'Platform, NFC & Mobile App',
    desc: 'User Management, Portfolios, NFC Management, Mobile App Releases, and Website Management',
  },
  {
    id: 'content',
    label: 'Content CMS & Blog Engine',
    desc: 'Blog Dashboard, Articles, Scheduled Posts, Media Library, Authors, Categories, and Tags',
  },
  {
    id: 'crm',
    label: 'CRM, Leads & Pipelines',
    desc: 'CRM Dashboard, Leads, Contacts, Companies, Pipelines, Deals, Tasks, and Campaigns',
  },
  {
    id: 'seo',
    label: 'SEO, Keywords & Redirects',
    desc: 'Meta tags, sitemaps, search engine indexing, and URL redirections',
  },
  {
    id: 'analytics',
    label: 'Analytics & Conversion Telemetry',
    desc: 'Traffic telemetry, conversion funnels, device retention, and regional breakdown',
  },
  {
    id: 'revenue',
    label: 'Revenue, Subscriptions & Orders',
    desc: 'Subscriptions, invoices, financial transactions, orders, and pricing plans',
  },
  {
    id: 'support',
    label: 'Support Desk & Reviews',
    desc: 'Support Tickets, user reviews & complaints, and dispute resolution',
  },
  {
    id: 'communication',
    label: 'Broadcast, Notifications & Email',
    desc: 'Notifications, Broadcast Centre, and Email Campaigns',
  },
  {
    id: 'security',
    label: 'Security & UEBA Monitoring',
    desc: 'UEBA Threat Monitoring, IP quarantine, session revocation, and audit trail inspection',
  },
  {
    id: 'system',
    label: 'System Settings, API & Roles',
    desc: 'Activity Logs, API Integrations, Admin Roles & Permissions, and system configuration',
  },
] as const;

export type AdminModuleId = typeof ADMIN_MODULES[number]['id'];

export const ALL_MODULES_TRUE: Record<AdminModuleId, boolean> = {
  overview: true,
  platform: true,
  content: true,
  crm: true,
  seo: true,
  analytics: true,
  revenue: true,
  support: true,
  communication: true,
  security: true,
  system: true,
};

export const ALL_MODULES_FALSE: Record<AdminModuleId, boolean> = {
  overview: true,
  platform: false,
  content: false,
  crm: false,
  seo: false,
  analytics: false,
  revenue: false,
  support: false,
  communication: false,
  security: false,
  system: false,
};

export interface RolePreset {
  key: string;
  role: AdminRole;
  title: string;
  description: string;
  isAllFeatures: boolean;
  permissions: Record<AdminModuleId, boolean>;
}

export const ROLE_PRESETS: RolePreset[] = [
  {
    key: 'SUPER_ADMIN',
    role: AdminRole.SUPER_ADMIN,
    title: 'Super Admin (All Functions & Features)',
    description: 'Full unrestricted platform control, billing, roles management, and database operations',
    isAllFeatures: true,
    permissions: { ...ALL_MODULES_TRUE },
  },
  {
    key: 'PLATFORM_ADMIN',
    role: AdminRole.ADMIN,
    title: 'Platform Admin',
    description: 'Operational management across users, portfolios, NFC tags, website, and support',
    isAllFeatures: false,
    permissions: {
      overview: true,
      platform: true,
      content: true,
      crm: true,
      seo: true,
      analytics: true,
      revenue: false,
      support: true,
      communication: true,
      security: true,
      system: false,
    },
  },
  {
    key: 'CONTENT_MANAGER',
    role: AdminRole.MODERATOR,
    title: 'Content & Blog Manager',
    description: 'Access to Blog CMS, article writing, media library, categories, and SEO metadata',
    isAllFeatures: false,
    permissions: {
      overview: true,
      platform: false,
      content: true,
      crm: false,
      seo: true,
      analytics: true,
      revenue: false,
      support: false,
      communication: true,
      security: false,
      system: false,
    },
  },
  {
    key: 'CRM_MANAGER',
    role: AdminRole.ADMIN,
    title: 'CRM & Sales Lead',
    description: 'Manage sales pipelines, customer leads, companies, deals, and financial orders',
    isAllFeatures: false,
    permissions: {
      overview: true,
      platform: false,
      content: false,
      crm: true,
      seo: false,
      analytics: true,
      revenue: true,
      support: false,
      communication: false,
      security: false,
      system: false,
    },
  },
  {
    key: 'SEO_SPECIALIST',
    role: AdminRole.MARKETING,
    title: 'SEO & Growth Specialist',
    description: 'Search engine optimization, keywords, sitemaps, redirects, and traffic analytics',
    isAllFeatures: false,
    permissions: {
      overview: true,
      platform: false,
      content: true,
      crm: false,
      seo: true,
      analytics: true,
      revenue: false,
      support: false,
      communication: false,
      security: false,
      system: false,
    },
  },
  {
    key: 'SUPPORT_AGENT',
    role: AdminRole.SUPPORT,
    title: 'Support Desk Agent',
    description: 'Review tickets, reply to customer inquiries, and manage user profile flags',
    isAllFeatures: false,
    permissions: {
      overview: true,
      platform: true,
      content: false,
      crm: false,
      seo: false,
      analytics: false,
      revenue: false,
      support: true,
      communication: false,
      security: false,
      system: false,
    },
  },
  {
    key: 'DATA_ANALYST',
    role: AdminRole.ANALYST,
    title: 'Data & Revenue Analyst',
    description: 'Access to traffic telemetry, user growth retention, orders, and financial metrics',
    isAllFeatures: false,
    permissions: {
      overview: true,
      platform: false,
      content: false,
      crm: false,
      seo: true,
      analytics: true,
      revenue: true,
      support: false,
      communication: false,
      security: false,
      system: false,
    },
  },
  {
    key: 'SECURITY_ANALYST',
    role: AdminRole.ADMIN,
    title: 'Security & UEBA Analyst',
    description: 'Monitor UEBA behavioral threats, investigate incidents, and manage IP/session containment',
    isAllFeatures: false,
    permissions: {
      overview: true,
      platform: true,
      content: false,
      crm: false,
      seo: false,
      analytics: true,
      revenue: false,
      support: false,
      communication: false,
      security: true,
      system: false,
    },
  },
];

export function isPrimarySuperAdmin(email: string | null | undefined): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return PRIMARY_SUPER_ADMIN_EMAILS.some((admin) => admin.toLowerCase() === normalized);
}

export interface AdminUserContext {
  id: number;
  email: string;
  role: AdminRole | 'SUPER_ADMIN';
  isSuperAdmin: boolean;
  permissions: Record<string, boolean>;
  userId?: number;
}

/**
 * Transport-agnostic administrator verification from a raw JWT string.
 * Reused by both Next.js App Router routes and standalone Fastify API.
 */
export async function verifyAdminFromToken(
  token: string | undefined,
  requiredModule?: AdminModuleId
): Promise<AdminUserContext | null> {
  if (!token) return null;

  const payload = await verifyJWT(token);
  if (!payload || !payload.email) return null;

  const normalizedEmail = payload.email.trim().toLowerCase();

  // 1. Primary Foundational Super Admins always have unconditional full clearance
  if (isPrimarySuperAdmin(normalizedEmail)) {
    return {
      id: 0,
      email: normalizedEmail,
      role: 'SUPER_ADMIN',
      isSuperAdmin: true,
      permissions: { ...ALL_MODULES_TRUE, all: true },
      userId: payload.userId,
    };
  }

  // 2. Query admin record from database
  try {
    const adminRecord = await prisma.admin.findUnique({
      where: { email: normalizedEmail },
    });

    if (!adminRecord) {
      return null;
    }

    const isRoleSuperAdmin = adminRecord.role === AdminRole.SUPER_ADMIN;

    let parsedPermissions: Record<string, boolean> = {};
    if (adminRecord.permissions && typeof adminRecord.permissions === 'object') {
      parsedPermissions = adminRecord.permissions as Record<string, boolean>;
    }

    // Super Admin role grants all features automatically
    if (isRoleSuperAdmin || parsedPermissions.all === true) {
      return {
        id: adminRecord.id,
        email: adminRecord.email,
        role: AdminRole.SUPER_ADMIN,
        isSuperAdmin: true,
        permissions: { ...ALL_MODULES_TRUE, all: true },
        userId: payload.userId,
      };
    }

    // Check specific module permission if requested
    if (requiredModule && requiredModule !== 'overview') {
      if (!parsedPermissions[requiredModule]) {
        console.warn(
          `[ADMIN_AUTH] Worker ${normalizedEmail} lacks permission for module: ${requiredModule}`
        );
        return null;
      }
    }

    return {
      id: adminRecord.id,
      email: adminRecord.email,
      role: adminRecord.role,
      isSuperAdmin: false,
      permissions: parsedPermissions,
      userId: payload.userId,
    };
  } catch (error) {
    console.error('[ADMIN_AUTH] Database lookup error during admin verification:', error);
    return null;
  }
}

/**
 * Validates whether the incoming Next.js request is issued by an authenticated administrator.
 * If requiredModule is specified, verifies that the administrator possesses permissions
 * for that specific functional module.
 */
export async function verifyAdmin(
  request: NextRequest,
  requiredModule?: AdminModuleId
): Promise<AdminUserContext | null> {
  let token = request.cookies.get('pertap_jwt')?.value;
  if (!token) {
    const authHeader = request.headers.get('authorization');
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.substring(7);
    } else {
      token = request.headers.get('x-pertap-token') || undefined;
    }
  }

  return verifyAdminFromToken(token, requiredModule);
}
