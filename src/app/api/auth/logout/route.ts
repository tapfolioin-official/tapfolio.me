import { NextResponse } from 'next/server';
import { withTransactionSecurity } from '@/lib/security';

export const POST = withTransactionSecurity(async (request: Request) => {
  const response = NextResponse.json({ success: true, message: 'Logged out successfully.' });
  response.cookies.set('pertap_jwt', '', {
    httpOnly: true,
    expires: new Date(0),
    path: '/'
  });
  return response;
});
