import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import prisma from '@/lib/db';
import { signJWT } from '@/lib/auth';
import { deriveSessionKey, withTransactionSecurity } from '@/lib/security';
import { ensureUserSetup } from '@/lib/user-setup';
import { rateLimit } from '@/lib/rate-limit';

export const POST = withTransactionSecurity(async (request: Request) => {
  try {
    // Rate limiting: 5 registrations per minute per IP
    const ip = request.headers.get('x-forwarded-for') || '127.0.0.1';
    if (!rateLimit(`register:${ip}`, 5, 60000)) {
      return NextResponse.json({ error: 'Too many registration attempts. Please try again later.' }, { status: 429 });
    }

    const { name: rawName, email: rawEmail, password, username: rawUsername } = await request.json();

    const name = typeof rawName === 'string' ? rawName.trim() : '';
    const email = typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : '';

    if (!name || !email || typeof password !== 'string' || !password) {
      return NextResponse.json({ error: 'Name, email, and password are required.' }, { status: 400 });
    }

    if (name.length < 2 || name.length > 80) {
      return NextResponse.json({ error: 'Name must be between 2 and 80 characters.' }, { status: 400 });
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: 'Invalid email address format.' }, { status: 400 });
    }

    if (password.length < 6) {
      return NextResponse.json({ error: 'Password must be at least 6 characters.' }, { status: 400 });
    }

    let username: string | undefined = undefined;
    if (rawUsername) {
      const cleanUsername = String(rawUsername).toLowerCase().trim();
      if (!/^[a-z0-9_-]{3,20}$/.test(cleanUsername)) {
        return NextResponse.json({ error: 'Username must be 3-20 characters long and contain only lowercase letters, numbers, hyphens, or underscores.' }, { status: 400 });
      }

      const existingProfile = await prisma.profile.findUnique({ where: { username: cleanUsername } });
      if (existingProfile) {
        console.warn(`[AUTH] Registration failed for email=${email}: username @${cleanUsername} is already taken`);
        return NextResponse.json({ error: 'Username is already taken.' }, { status: 400 });
      }
      username = cleanUsername;
    }

    const passwordHash = await bcrypt.hash(password, 10);

    // Atomically consume the verified OTP challenge and create the user
    // to prevent duplicate accounts or OTP reuse under concurrent requests.
    const txResult = await prisma.$transaction(async (tx) => {
      const existingUser = await tx.user.findUnique({ where: { email } });
      if (existingUser) {
        return { error: 'User with this email already exists.', status: 400 as const };
      }

      const consumed = await tx.emailVerification.deleteMany({
        where: { email, verified: true },
      });
      if (consumed.count === 0) {
        return {
          error: 'Email address has not been verified. Please verify your email first.',
          status: 400 as const,
        };
      }

      const createdUser = await tx.user.create({
        data: { name, email, passwordHash },
      });
      return { user: createdUser };
    });

    if ('error' in txResult) {
      return NextResponse.json({ error: txResult.error }, { status: txResult.status });
    }

    const user = txResult.user;

    // Run user setup synchronously to guarantee profile readiness before redirection
    let profile = null;
    try {
      profile = await ensureUserSetup(user.id, user.email, user.name, username);
    } catch (err) {
      console.error(`[AUTH] Synchronous ensureUserSetup failed for user ${user.id} during registration:`, err);
    }

    const finalUsername = profile ? profile.username : (username || email.split('@')[0].toLowerCase().replace(/[^a-z0-9_-]/g, ''));
    console.log(`[AUTH] Successfully registered new user: email=${email}, userId=${user.id}, username=@${finalUsername}`);

    const token = await signJWT({
      userId: user.id,
      email: user.email,
      tokenVersion: user.tokenVersion ?? 0,
    });

    const response = NextResponse.json({
      success: true,
      message: 'User registered successfully!',
      token,
      transactionKey: await deriveSessionKey(token),
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        username: finalUsername,
        profileReady: false,
      }
    }, { status: 201 });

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
    console.error('Registration error:', error);
    return NextResponse.json({ error: 'Something went wrong.' }, { status: 500 });
  }
});

