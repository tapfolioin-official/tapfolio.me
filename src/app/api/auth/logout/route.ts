import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { withTransactionSecurity } from '@/lib/security';
import { verifyJWT } from '@/lib/auth';
import { revokeToken } from '@/lib/session-revocation';
import { recordAuditLog } from '@/lib/audit';

export const POST = withTransactionSecurity(async (request: Request) => {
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

  if (token) {
    const payload = await verifyJWT(token, { checkDatabase: false });
    await revokeToken(token, payload?.userId, 'LOGOUT');
    void recordAuditLog({
      action: 'LOGOUT',
      module: 'auth',
      actorEmail: payload?.email,
      targetType: 'Session',
      targetId: payload?.userId,
      request,
    });
  }

  const response = NextResponse.json({ success: true, message: 'Logged out successfully.' });
  response.cookies.set('pertap_jwt', '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    expires: new Date(0),
    path: '/',
  });
  if (process.env.NODE_ENV === 'production') {
    response.cookies.set('pertap_jwt', '', {
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      domain: process.env.COOKIE_DOMAIN || '.tapfolio.me',
      expires: new Date(0),
      path: '/',
    });
  }
  return response;
});
