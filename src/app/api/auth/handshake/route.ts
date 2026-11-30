import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { deriveHandshakeKey } from '@/lib/security';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const handshakeToken = `hs_${Date.now()}_${crypto.randomBytes(16).toString('hex')}`;
  const transactionKey = await deriveHandshakeKey(handshakeToken);

  return NextResponse.json({
    success: true,
    handshakeToken,
    transactionKey,
    expiresIn: 86400, // 24 hours
  });
}

