import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import prisma from '@/lib/db';
import { verifyJWT } from '@/lib/auth';
import { withTransactionSecurity } from '@/lib/security';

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

    const pending = await prisma.connection.findMany({
      where: {
        receiverId: payload.userId,
        status: 'pending',
      },
      orderBy: { createdAt: 'desc' },
      include: {
        requester: {
          include: {
            profile: {
              select: {
                id: true,
                name: true,
                avatar: true,
                tagline: true,
                diamonds: true,
                tapCount: true,
                tags: true,
              },
            },
            sentConnections: {
              where: { status: 'accepted' },
              select: { id: true },
            },
            receivedConnections: {
              where: { status: 'accepted' },
              select: { id: true },
            },
          },
        },
      },
    });

    const requests = pending.map(conn => {
      const connectionCount = (conn.requester.sentConnections?.length ?? 0) + (conn.requester.receivedConnections?.length ?? 0);
      return {
        id: conn.id,
        via: conn.via,
        createdAt: conn.createdAt,
        requester: {
          userId: conn.requester.id,
          name: conn.requester.profile?.name ?? conn.requester.name,
          avatar: conn.requester.profile?.avatar ?? '/profile_avatar.png',
          tagline: conn.requester.profile?.tagline ?? '',
          profileId: conn.requester.profile?.id ?? null,
          diamonds: conn.requester.profile?.diamonds ?? '0',
          connectionCount,
          tapCount: conn.requester.profile?.tapCount ?? 0,
          tags: conn.requester.profile?.tags ?? [],
        },
      };
    });

    return NextResponse.json({ success: true, requests });
  } catch (error: any) {
    console.error('Connection requests error:', error);
    return NextResponse.json({ error: 'Something went wrong.' }, { status: 500 });
  }
});
