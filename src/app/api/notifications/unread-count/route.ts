import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import prisma from '@/lib/db';
import { verifyJWT } from '@/lib/auth';
import { withTransactionSecurity } from '@/lib/security';

// GET /api/notifications/unread-count
export const GET = withTransactionSecurity(async (request: Request) => {
  try {
    let token: string | undefined;
    const authHeader = request.headers.get('authorization');
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.substring(7);
    }
    if (!token) {
      token = request.headers.get('x-pertap-token') || undefined;
    }
    if (!token) {
      try {
        const cookieStore = await cookies();
        token = cookieStore.get('pertap_jwt')?.value;
      } catch (_) {}
    }
    if (!token) return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 });

    const payload = await verifyJWT(token);
    if (!payload) return NextResponse.json({ error: 'Invalid token.' }, { status: 401 });

    const count = await prisma.notification.count({
      where: { receiverId: payload.userId, isRead: false },
    });

    return NextResponse.json({ success: true, count });
  } catch (error) {
    console.error('[NOTIFICATIONS] unread-count error:', error);
    return NextResponse.json({ error: 'Something went wrong.' }, { status: 500 });
  }
});
