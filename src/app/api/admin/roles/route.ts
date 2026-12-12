import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';
import {
  verifyAdmin,
  isPrimarySuperAdmin,
  PRIMARY_SUPER_ADMIN_EMAILS,
  ADMIN_MODULES,
  ROLE_PRESETS,
  ALL_MODULES_TRUE,
} from '@/lib/admin-auth';
import { AdminRole, Prisma } from '@prisma/client';

export async function GET(request: NextRequest) {
  try {
    const caller = await verifyAdmin(request, 'system');
    if (!caller) {
      return NextResponse.json(
        { error: 'Unauthorized: Administrative credentials required.', code: 'FORBIDDEN' },
        { status: 403 }
      );
    }

    const searchParams = request.nextUrl.searchParams;
    const userSearchQuery = searchParams.get('q')?.trim().toLowerCase() || '';

    // 1. Fetch all admins from DB
    const dbAdmins = await prisma.admin.findMany({
      orderBy: { createdAt: 'desc' },
    });

    // 2. Fetch user profile data for matching admins
    const adminEmails = dbAdmins.map((a) => a.email.toLowerCase());
    PRIMARY_SUPER_ADMIN_EMAILS.forEach((e) => {
      if (!adminEmails.includes(e.toLowerCase())) adminEmails.push(e.toLowerCase());
    });

    const matchedUsers = await prisma.user.findMany({
      where: {
        email: { in: adminEmails },
      },
      select: {
        id: true,
        name: true,
        email: true,
        profile: {
          select: {
            username: true,
            avatar: true,
          },
        },
      },
    });

    const userMap = new Map<string, (typeof matchedUsers)[number]>();
    matchedUsers.forEach((u) => userMap.set(u.email.toLowerCase(), u));

    // 3. Assemble primary foundational super admins
    const primaryAdmins = PRIMARY_SUPER_ADMIN_EMAILS.map((email, idx) => {
      const u = userMap.get(email.toLowerCase());
      const inDb = dbAdmins.find((a) => a.email.toLowerCase() === email.toLowerCase());

      return {
        id: inDb?.id ?? -(idx + 1),
        email: email.toLowerCase(),
        name: u?.name || (email.includes('nibras') ? 'Nibrasul Haqq' : 'Tapfolio System Owner'),
        username: u?.profile?.username || 'founder',
        avatar: u?.profile?.avatar || null,
        role: 'SUPER_ADMIN',
        isSuperAdmin: true,
        isPrimary: true,
        isProtected: true,
        permissions: ALL_MODULES_TRUE,
        createdAt: inDb?.createdAt ? inDb.createdAt.toISOString() : '2026-01-01T00:00:00.000Z',
        updatedAt: inDb?.updatedAt ? inDb.updatedAt.toISOString() : '2026-01-01T00:00:00.000Z',
      };
    });

    // 4. Assemble worker accounts from DB (excluding primary super admins to avoid duplication)
    const workerAdmins = dbAdmins
      .filter((a) => !isPrimarySuperAdmin(a.email))
      .map((a) => {
        const u = userMap.get(a.email.toLowerCase());
        const isSuperAdmin = a.role === AdminRole.SUPER_ADMIN;
        let perms = (a.permissions as Record<string, boolean>) || {};
        if (isSuperAdmin) {
          perms = { ...ALL_MODULES_TRUE, all: true };
        }

        return {
          id: a.id,
          email: a.email.toLowerCase(),
          name: u?.name || a.email.split('@')[0],
          username: u?.profile?.username || null,
          avatar: u?.profile?.avatar || null,
          role: a.role,
          isSuperAdmin,
          isPrimary: false,
          isProtected: false,
          permissions: perms,
          createdAt: a.createdAt.toISOString(),
          updatedAt: a.updatedAt.toISOString(),
        };
      });

    const seenAdminEmails = new Set<string>();
    const allAdmins = [...primaryAdmins, ...workerAdmins].filter((a) => {
      const key = a.email.toLowerCase();
      if (seenAdminEmails.has(key)) return false;
      seenAdminEmails.add(key);
      return true;
    });

    // 5. Query candidate registered accounts that are not yet admins
    const existingAdminEmails = allAdmins.map((a) => a.email.toLowerCase());
    const userWhereClause: any = {
      email: { notIn: existingAdminEmails },
    };

    if (userSearchQuery) {
      userWhereClause.OR = [
        { email: { contains: userSearchQuery, mode: 'insensitive' } },
        { name: { contains: userSearchQuery, mode: 'insensitive' } },
        { profile: { username: { contains: userSearchQuery, mode: 'insensitive' } } },
      ];
    }

    const candidateUsers = await prisma.user.findMany({
      where: userWhereClause,
      select: {
        id: true,
        name: true,
        email: true,
        createdAt: true,
        profile: {
          select: {
            username: true,
            avatar: true,
            tagline: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });

    return NextResponse.json({
      success: true,
      admins: allAdmins,
      availableUsers: candidateUsers.map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email.toLowerCase(),
        username: u.profile?.username || null,
        avatar: u.profile?.avatar || null,
        title: u.profile?.tagline || 'Registered Account',
      })),
      currentCaller: caller,
      modules: ADMIN_MODULES,
      presets: ROLE_PRESETS,
    });
  } catch (error: any) {
    console.error('[API/ADMIN/ROLES/GET] Error:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to fetch admin roles and workers.' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const caller = await verifyAdmin(request, 'system');
    if (!caller) {
      return NextResponse.json(
        { error: 'Unauthorized: Super Admin credentials required to modify roles.', code: 'FORBIDDEN' },
        { status: 403 }
      );
    }

    // Only Super Admins are allowed to grant, modify, or revoke admin privileges
    if (!caller.isSuperAdmin) {
      return NextResponse.json(
        { error: 'Only Super Administrators can manage worker permissions and roles.', code: 'INSUFFICIENT_PERMISSIONS' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const { action, email, role, permissions } = body;

    if (!action || !email) {
      return NextResponse.json(
        { error: 'Action and target email are required fields.' },
        { status: 400 }
      );
    }

    const targetEmail = email.trim().toLowerCase();

    // ─────────────────────────────────────────────────────────
    // ACTION: GRANT_ADMIN (or UPDATE_PERMISSIONS)
    // ─────────────────────────────────────────────────────────
    if (action === 'GRANT_ADMIN' || action === 'UPDATE_PERMISSIONS') {
      if (isPrimarySuperAdmin(targetEmail)) {
        return NextResponse.json(
          { error: 'Foundational Super Admin accounts are protected and cannot be modified.' },
          { status: 400 }
        );
      }

      // Determine Role & Permissions
      const isSuperAdminRequested = role === 'SUPER_ADMIN' || permissions?.all === true;

      let dbRole: AdminRole = AdminRole.ADMIN;
      if (isSuperAdminRequested) {
        dbRole = AdminRole.SUPER_ADMIN;
      } else if (Object.values(AdminRole).includes(role as AdminRole)) {
        dbRole = role as AdminRole;
      }

      const finalPermissions: Record<string, boolean> = isSuperAdminRequested
        ? { ...ALL_MODULES_TRUE, all: true }
        : {
            overview: true,
            platform: Boolean(permissions?.platform),
            content: Boolean(permissions?.content),
            crm: Boolean(permissions?.crm),
            seo: Boolean(permissions?.seo),
            analytics: Boolean(permissions?.analytics),
            revenue: Boolean(permissions?.revenue),
            support: Boolean(permissions?.support),
            communication: Boolean(permissions?.communication),
            security: Boolean(permissions?.security),
            system: Boolean(permissions?.system),
          };

      const before = await prisma.admin.findUnique({
        where: { email: targetEmail },
      });

      const updatedAdmin = await prisma.admin.upsert({
        where: { email: targetEmail },
        create: {
          email: targetEmail,
          role: dbRole,
          permissions: finalPermissions,
        },
        update: {
          role: dbRole,
          permissions: finalPermissions,
        },
      });

      // Audit Log
      try {
        await prisma.auditLog.create({
          data: {
            adminId: caller.id > 0 ? caller.id : null,
            action: action === 'GRANT_ADMIN' ? 'ADMIN_ACCESS_GRANTED' : 'ADMIN_PERMISSIONS_UPDATED',
            module: 'system',
            targetType: 'admin_worker',
            targetId: targetEmail,
            before: before ? { role: before.role, permissions: before.permissions } : Prisma.JsonNull,
            after: { role: updatedAdmin.role, permissions: updatedAdmin.permissions },
            userAgent: request.headers.get('user-agent') || undefined,
            ipAddress: request.headers.get('x-forwarded-for')?.split(',')[0].trim() || '127.0.0.1',
          },
        });
      } catch (logErr) {
        console.warn('[API/ADMIN/ROLES] Failed to record audit log:', logErr);
      }

      return NextResponse.json({
        success: true,
        message: isSuperAdminRequested
          ? `Super Admin full access granted to ${targetEmail}!`
          : `Admin access configured with selective features for ${targetEmail}!`,
        admin: updatedAdmin,
      });
    }

    // ─────────────────────────────────────────────────────────
    // ACTION: REVOKE_ADMIN
    // ─────────────────────────────────────────────────────────
    if (action === 'REVOKE_ADMIN') {
      if (isPrimarySuperAdmin(targetEmail)) {
        return NextResponse.json(
          { error: 'Cannot revoke foundational Super Admin accounts.' },
          { status: 400 }
        );
      }

      if (targetEmail === caller.email.toLowerCase()) {
        return NextResponse.json(
          { error: 'You cannot revoke your own administrator account.' },
          { status: 400 }
        );
      }

      const existing = await prisma.admin.findUnique({
        where: { email: targetEmail },
      });

      if (!existing) {
        return NextResponse.json(
          { error: 'No active admin record found for this email.' },
          { status: 404 }
        );
      }

      await prisma.admin.delete({
        where: { email: targetEmail },
      });

      // Audit Log
      try {
        await prisma.auditLog.create({
          data: {
            adminId: caller.id > 0 ? caller.id : null,
            action: 'ADMIN_ACCESS_REVOKED',
            module: 'system',
            targetType: 'admin_worker',
            targetId: targetEmail,
            before: { role: existing.role, permissions: existing.permissions },
            after: Prisma.JsonNull,
            userAgent: request.headers.get('user-agent') || undefined,
            ipAddress: request.headers.get('x-forwarded-for')?.split(',')[0].trim() || '127.0.0.1',
          },
        });
      } catch (logErr) {
        console.warn('[API/ADMIN/ROLES] Failed to record audit log:', logErr);
      }

      return NextResponse.json({
        success: true,
        message: `Admin privileges successfully revoked for ${targetEmail}.`,
      });
    }

    return NextResponse.json(
      { error: `Unknown action: ${action}. Expected GRANT_ADMIN, UPDATE_PERMISSIONS, or REVOKE_ADMIN.` },
      { status: 400 }
    );
  } catch (error: any) {
    console.error('[API/ADMIN/ROLES/POST] Error:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to process admin role modification.' },
      { status: 500 }
    );
  }
}
