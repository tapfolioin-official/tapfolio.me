import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import prisma from '@/lib/db';
import { signJWT } from '@/lib/auth';
import { ensureUserSetup } from '@/lib/user-setup';
import { rateLimit } from '@/lib/rate-limit';
import { deriveSessionKey, withTransactionSecurity } from '@/lib/security';
import { recordUebaEvent } from '@/lib/ueba/ueba-service';
import { recordAuditLog } from '@/lib/audit';

export const POST = withTransactionSecurity(async (request: Request) => {
  try {
    // Rate limiting: 10 login attempts per minute per IP
    const ip = request.headers.get('x-forwarded-for')?.split(',')[0].trim() || '127.0.0.1';
    const clientType = request.headers.get('x-pertap-client') === 'mobile-app' ? 'mobile' : 'web';
    const userAgent = request.headers.get('user-agent') || 'unknown';

    if (!rateLimit(`login:${ip}`, 10, 60000)) {
      recordUebaEvent({
        eventType: 'RATE_LIMIT_EXCEEDED',
        severity: 'HIGH',
        clientType,
        ipAddress: ip,
        path: '/api/auth/login',
        method: 'POST',
        detail: `Rate limit exceeded on login endpoint from IP ${ip}`,
      }).catch(() => {});
      return NextResponse.json({ error: 'Too many login attempts. Please try again later.' }, { status: 429 });
    }

    const { email, password } = await request.json();

    if (!email || !password) {
      return NextResponse.json({ error: 'Email and password are required.' }, { status: 400 });
    }

    const user = await prisma.user.findUnique({
      where: { email },
      include: { profile: true }
    });

    if (!user || !user.passwordHash || !(await bcrypt.compare(password, user.passwordHash))) {
      console.warn(`[AUTH] Failed login attempt for email=${email}: invalid credentials`);
      recordUebaEvent({
        eventType: 'FAILED_LOGIN',
        severity: 'MEDIUM',
        clientType,
        userId: user?.id,
        ipAddress: ip,
        path: '/api/auth/login',
        method: 'POST',
        detail: `Failed login attempt for email=${email}: invalid credentials`,
        metadata: { email: email.toLowerCase(), userAgent },
      }).catch(() => {});

      if (user) {
        prisma.loginHistory
          .create({
            data: {
              userId: user.id,
              ipAddress: ip,
              device: userAgent.substring(0, 100),
              success: false,
            },
          })
          .catch(() => {});
      }

      void recordAuditLog({
        action: 'LOGIN_FAILED',
        module: 'auth',
        actorEmail: email,
        targetType: 'User',
        targetId: user?.id,
        after: { reason: 'Invalid credentials' },
        request,
      });

      return NextResponse.json({ error: 'Invalid email or password.' }, { status: 401 });
    }

    // Record verified successful login
    recordUebaEvent({
      eventType: 'LOGIN_SUCCESS',
      severity: 'LOW',
      clientType,
      userId: user.id,
      ipAddress: ip,
      path: '/api/auth/login',
      method: 'POST',
      detail: `Successful login for user ${user.id} (${user.email})`,
      metadata: { email: user.email, userAgent },
    }).catch(() => {});

    prisma.loginHistory
      .create({
        data: {
          userId: user.id,
          ipAddress: ip,
          device: userAgent.substring(0, 100),
          success: true,
        },
      })
      .catch(() => {});

    // Run user setup synchronously to guarantee profile readiness before redirection
    try {
      await ensureUserSetup(user.id, user.email, user.name);
    } catch (err) {
      console.error(`[AUTH] Synchronous ensureUserSetup failed for user ${user.id} on login:`, err);
    }

    console.log(`[AUTH] Successful login for email=${email}, userId=${user.id}`);

    // Check administrative privileges for token embedding
    const isSuperAdminEmail =
      user.email === 'nibrasulhaqqamini@gmail.com' ||
      user.email === 'tapfolio.in@gmail.com' ||
      (process.env.ADMIN_EMAIL && user.email === process.env.ADMIN_EMAIL);

    let isAdmin = Boolean(isSuperAdminEmail);
    let adminRole: string | undefined = isSuperAdminEmail ? 'SUPER_ADMIN' : undefined;
    let permissions: Record<string, boolean> | undefined = undefined;

    if (!isAdmin) {
      try {
        const adminRecord = await prisma.admin.findUnique({
          where: { email: user.email.toLowerCase().trim() },
        });
        if (adminRecord) {
          isAdmin = true;
          adminRole = adminRecord.role;
          permissions = (adminRecord.permissions as Record<string, boolean>) || undefined;
        }
      } catch (err) {
        console.error('[AUTH] Admin status check error on login:', err);
      }
    }

    void recordAuditLog({
      action: isAdmin ? 'ADMIN_LOGIN_SUCCESS' : 'USER_LOGIN_SUCCESS',
      module: 'auth',
      actorEmail: user.email,
      targetType: 'User',
      targetId: user.id,
      after: { isAdmin, role: adminRole || 'USER' },
      request,
    });

    const token = await signJWT({
      userId: user.id,
      email: user.email,
      isAdmin,
      role: adminRole,
      permissions,
      tokenVersion: user.tokenVersion ?? 0,
    });

    const response = NextResponse.json({
      success: true,
      token,
      transactionKey: await deriveSessionKey(token),
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        profileId: user.profile?.id,
        profileReady: user.profileReady,
      },
      admin: {
        isAdmin,
        role: adminRole || null,
        permissions: permissions || (isAdmin ? { all: true } : {})
      }
    });

    response.cookies.set('pertap_jwt', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      domain: process.env.NODE_ENV === 'production' ? (process.env.COOKIE_DOMAIN || '.tapfolio.me') : undefined,
      maxAge: 7 * 24 * 60 * 60, // 7 days
      path: '/'
    });

    return response;
  } catch (error: any) {
    console.error('Login error:', error);
    return NextResponse.json({ error: 'Something went wrong.' }, { status: 500 });
  }
});

