import { NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { verifyOTPHash } from '@/lib/otp';
import { rateLimit } from '@/lib/rate-limit';
import { withTransactionSecurity } from '@/lib/security';

export const POST = withTransactionSecurity(async (request: Request) => {
  try {
    // Basic IP rate limiting: 20 verification attempts per minute per IP
    const ip = request.headers.get('x-forwarded-for') || '127.0.0.1';
    if (!rateLimit(`verify-otp-ip:${ip}`, 20, 60000)) {
      return NextResponse.json({ error: 'Too many requests. Please try again later.' }, { status: 429 });
    }

    const body = await request.json();
    const { email: rawEmail, otp } = body;

    if (!rawEmail || !otp) {
      return NextResponse.json({ error: 'Email and verification code are required.' }, { status: 400 });
    }

    const email = rawEmail.toLowerCase().trim();

    // 1. Retrieve the verification record
    const record = await prisma.emailVerification.findUnique({
      where: { email }
    });

    if (!record) {
      return NextResponse.json({ error: 'No verification request found for this email. Please request a code.' }, { status: 400 });
    }

    // 2. If already verified, succeed immediately
    if (record.verified) {
      return NextResponse.json({ success: true, message: 'Email verified successfully.' });
    }

    // 3. Rule: Check attempt limits
    if (record.attempts >= 5) {
      return NextResponse.json({
        error: 'Too many incorrect attempts. Verification blocked. Please request a new code.'
      }, { status: 429 });
    }

    // 4. Rule: Check expiration (10 minutes)
    if (new Date() > record.expiresAt) {
      return NextResponse.json({ error: 'Verification code has expired. Please request a new one.' }, { status: 400 });
    }

    // 5. Constant-time OTP verification with atomic claim
    if (verifyOTPHash(String(otp).trim(), record.otpHash)) {
      const updated = await prisma.emailVerification.updateMany({
        where: {
          email,
          verified: false,
          attempts: { lt: 5 },
          expiresAt: { gt: new Date() },
        },
        data: {
          verified: true,
          attempts: 0,
        },
      });

      if (updated.count === 0) {
        return NextResponse.json({
          error: 'Verification code is no longer valid. Please request a new one.',
        }, { status: 400 });
      }

      console.log(`[OTP] Email verified successfully: email=${email}`);

      return NextResponse.json({
        success: true,
        message: 'Email verified successfully.',
      });
    } else {
      // Failure: Increment attempts counter
      const newAttempts = record.attempts + 1;
      await prisma.emailVerification.update({
        where: { email },
        data: {
          attempts: newAttempts
        }
      });

      console.warn(`[OTP] Failed verification attempt (${newAttempts}/5) for email=${email}`);

      if (newAttempts >= 5) {
        return NextResponse.json({
          error: 'Too many incorrect attempts. Verification blocked. Please request a new code.'
        }, { status: 429 });
      }

      return NextResponse.json({
        error: `Invalid verification code. You have ${5 - newAttempts} attempts remaining.`
      }, { status: 400 });
    }
  } catch (error: any) {
    console.error('Verify OTP error:', error);
    return NextResponse.json({ error: 'Something went wrong.' }, { status: 500 });
  }
});
