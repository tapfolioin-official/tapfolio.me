import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { deriveHandshakeKey, withTransactionSecurity } from '@/lib/security';

export const GET = withTransactionSecurity(async (request: Request) => {
  const handshakeToken = `hs_${Date.now()}_${crypto.randomBytes(16).toString('hex')}`;
  const transactionKey = await deriveHandshakeKey(handshakeToken);

  return NextResponse.json({
    success: true,
    handshakeToken,
    transactionKey,
    expiresIn: 86400, // 24 hours
  });
});

