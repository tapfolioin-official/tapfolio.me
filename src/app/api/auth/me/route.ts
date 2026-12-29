import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import prisma from '@/lib/db';
import { verifyJWT } from '@/lib/auth';
import { revokeToken } from '@/lib/session-revocation';
import { withTransactionSecurity } from '@/lib/security';

export const GET = withTransactionSecurity(async (request: Request) => {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('pertap_jwt')?.value;

    if (!token) {
      return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 });
    }

    const payload = await verifyJWT(token);
    if (!payload) {
      return NextResponse.json({ error: 'Invalid token.' }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: {
        id: true,
        name: true,
        email: true,
        profileReady: true,
        profile: {
          include: {
            tags: true,
            socials: true
          }
        }
      }
    });

    if (!user) {
      return NextResponse.json({ error: 'User not found.' }, { status: 404 });
    }

    // Check admin status for dashboard and console clearance
    const isSuperAdminEmail =
      user.email === 'nibrasulhaqqamini@gmail.com' ||
      user.email === 'tapfolio.in@gmail.com' ||
      (process.env.ADMIN_EMAIL && user.email === process.env.ADMIN_EMAIL);

    let isAdmin = Boolean(isSuperAdminEmail);
    let adminRole: string | null = isSuperAdminEmail ? 'SUPER_ADMIN' : null;
    let permissions: Record<string, boolean> = isSuperAdminEmail ? { all: true } : {};

    if (!isSuperAdminEmail) {
      try {
        const adminRecord = await prisma.admin.findUnique({
          where: { email: user.email.toLowerCase().trim() },
        });
        if (adminRecord) {
          isAdmin = true;
          adminRole = adminRecord.role;
          permissions = (adminRecord.permissions as Record<string, boolean>) || {};
        }
      } catch (err) {
        console.error('[AUTH/ME] Failed to retrieve admin privileges:', err);
      }
    }

    return NextResponse.json({
      success: true,
      user,
      admin: {
        isAdmin,
        role: adminRole,
        permissions,
        isSuperAdmin: isSuperAdminEmail || adminRole === 'SUPER_ADMIN'
      }
    });
  } catch (error) {
    console.error('Me error:', error);
    return NextResponse.json({ error: 'Something went wrong.' }, { status: 500 });
  }
});

export const DELETE = withTransactionSecurity(async (request: Request) => {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('pertap_jwt')?.value;

    if (!token) {
      return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 });
    }

    const payload = await verifyJWT(token);
    if (!payload) {
      return NextResponse.json({ error: 'Invalid token.' }, { status: 401 });
    }

    // Delete the user from database (cascades down to other models)
    await prisma.user.delete({
      where: { id: payload.userId }
    });

    // Revoke token server-side immediately
    await revokeToken(token, payload.userId, 'ACCOUNT_DELETION');

    console.log(`[AUTH] Successfully deleted account and revoked tokens for userId=${payload.userId}`);

    const response = NextResponse.json({ success: true, message: 'Account deleted successfully.' });

    // Clear JWT cookie
    response.cookies.set('pertap_jwt', '', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: 0,
      path: '/'
    });

    return response;
  } catch (error) {
    console.error('[AUTH] Account deletion error:', error);
    return NextResponse.json({ error: 'Something went wrong.' }, { status: 500 });
  }
});
