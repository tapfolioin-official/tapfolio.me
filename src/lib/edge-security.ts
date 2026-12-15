/**
 * TAPFOLIO — Edge-Safe Transaction Security & Cryptographic Verifier
 *
 * Runs in Next.js Edge Runtime (middleware) and Node.js environments.
 * Uses Web Crypto API exclusively: zero Prisma, zero database sockets, zero Node.js internals.
 */

import { NextRequest, NextResponse } from 'next/server';

// Server-side master transaction secret (stored in server env, never sent to clients)
const SERVER_MASTER_SECRET =
  process.env.SERVER_MASTER_TRANSACTION_SECRET ||
  process.env.API_TRANSACTION_SECRET ||
  process.env.JWT_SECRET ||
  'tapfolio_srv_sec_prod_rot2_9f8a3c1e5b7d_active';

// Process-local nonce cache for high-throughput fast-path checks (nonce -> expiration timestamp)
const nonceCache = new Map<string, number>();

// Allowed clock skew window (5 minutes in milliseconds)
export const MAX_CLOCK_SKEW_MS = 5 * 60 * 1000;

function bufferToHex(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.substring(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function purgeExpiredNonces() {
  const now = Date.now();
  for (const [nonce, expiresAt] of nonceCache.entries()) {
    if (now > expiresAt) {
      nonceCache.delete(nonce);
    }
  }
}

/**
 * Fast in-memory nonce verification and replay protection.
 * Safe for Edge Runtime and high-throughput transaction verification.
 */
export async function registerAndVerifyNonce(
  nonce: string,
  reqTime: number
): Promise<{ valid: boolean; error?: string }> {
  purgeExpiredNonces();

  if (nonceCache.has(nonce)) {
    return {
      valid: false,
      error: 'Replay attack detected: Transaction nonce has already been consumed.',
    };
  }

  nonceCache.set(nonce, reqTime + MAX_CLOCK_SKEW_MS);
  return { valid: true };
}

export function resetServerNonceCache() {
  nonceCache.clear();
}

/**
 * Computes HMAC-SHA256 of text using Web Crypto API.
 */
export async function computeHmacSha256(text: string, secretKey: string): Promise<string> {
  const encoder = new TextEncoder();
  const keyData = encoder.encode(secretKey);
  const messageData = encoder.encode(text);

  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyData,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signatureBuffer = await crypto.subtle.sign('HMAC', cryptoKey, messageData);
  return bufferToHex(signatureBuffer);
}

/**
 * Derives a dynamic session signing key from a base transaction secret and user session token.
 */
export async function deriveSessionKey(
  userSessionToken: string,
  baseSecret: string = SERVER_MASTER_SECRET
): Promise<string> {
  const context = `session_key:${userSessionToken.trim()}`;
  return computeHmacSha256(context, baseSecret);
}

/**
 * Computes deterministic SHA-256 hash of a JWT for secure indexing.
 */
export async function hashToken(token: string): Promise<string> {
  const input = new TextEncoder().encode(token.trim());
  const digest = await crypto.subtle.digest('SHA-256', input as any);
  return bufferToHex(digest);
}

/**
 * Generates a cryptographically strong random hex nonce.
 */
export function generateSecureNonce(bytes = 16): string {
  const array = new Uint8Array(bytes);
  crypto.getRandomValues(array);
  return bufferToHex(array.buffer);
}

/**
 * Checks whether an incoming request claims to be a mobile client.
 */
export function isMobileRequest(request: Request | NextRequest): boolean {
  const clientHeader = request.headers.get('x-pertap-client');
  const signature = request.headers.get('x-pertap-signature');
  return Boolean(clientHeader?.toLowerCase().startsWith('mobile-') || signature);
}

/**
 * Resolves the expected cryptographic secret for an incoming request.
 */
export async function resolveRequestSecret(request: Request | NextRequest): Promise<string> {
  const handshakeId = request.headers.get('x-pertap-handshake');
  if (handshakeId && handshakeId.trim().length > 0) {
    return deriveHandshakeKey(handshakeId.trim());
  }

  let sessionToken: string | undefined;
  const authHeader = request.headers.get('authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    sessionToken = authHeader.substring(7);
  }
  if (!sessionToken) {
    sessionToken = request.headers.get('x-pertap-token') || undefined;
  }
  if (!sessionToken && 'cookies' in request) {
    try {
      const cookie = (request as any).cookies?.get?.('pertap_jwt')?.value;
      if (cookie) sessionToken = cookie;
    } catch (_) {}
  }
  if (!sessionToken) {
    const rawCookies = request.headers.get('cookie') || '';
    const match = rawCookies.match(/pertap_jwt=([^;]+)/);
    if (match?.[1]) sessionToken = match[1];
  }

  if (sessionToken && sessionToken.trim().length > 0) {
    return deriveSessionKey(sessionToken.trim());
  }

  return SERVER_MASTER_SECRET;
}

/**
 * Derives an ephemeral handshake key for pre-authentication mobile flows.
 */
export async function deriveHandshakeKey(
  handshakeId: string,
  baseSecret: string = SERVER_MASTER_SECRET
): Promise<string> {
  const context = `handshake_key:${handshakeId.trim()}`;
  return computeHmacSha256(context, baseSecret);
}

export interface VerificationResult {
  valid: boolean;
  isMobile: boolean;
  error?: string;
  status?: number;
  nonce?: string;
  timestamp?: string;
  resolvedSecret?: string;
}

/**
 * Validates request integrity, timestamp freshness, and nonce uniqueness (anti-replay).
 * Runs safely in Edge Runtime.
 */
export async function verifyTransactionSecurity(request: NextRequest): Promise<VerificationResult> {
  const clientHeader = request.headers.get('x-pertap-client');
  const signature = request.headers.get('x-pertap-signature');

  const isMobile = clientHeader?.toLowerCase().startsWith('mobile-') || Boolean(signature);
  if (!isMobile) {
    return { valid: true, isMobile: false };
  }

  const timestamp = request.headers.get('x-pertap-timestamp');
  const nonce = request.headers.get('x-pertap-nonce');
  const bodyHash = request.headers.get('x-pertap-body-hash');

  // 1. Verify all required security headers are present
  if (!timestamp || !nonce || !bodyHash || !signature) {
    return {
      valid: false,
      isMobile: true,
      error: 'Missing required security transaction headers (Timestamp, Nonce, Body-Hash, or Signature).',
      status: 400,
    };
  }

  // 2. Validate timestamp freshness (Replay attack & expiration prevention)
  const reqTime = parseInt(timestamp, 10);
  if (isNaN(reqTime)) {
    return {
      valid: false,
      isMobile: true,
      error: 'Invalid security timestamp format.',
      status: 400,
    };
  }

  const now = Date.now();
  if (Math.abs(now - reqTime) > MAX_CLOCK_SKEW_MS) {
    return {
      valid: false,
      isMobile: true,
      error: 'Request timestamp expired or device clock skewed (must be within 5 minutes).',
      status: 403,
    };
  }

  // 3. Fast-path memory nonce verification
  const nonceRes = await registerAndVerifyNonce(nonce, reqTime);
  if (!nonceRes.valid) {
    return {
      valid: false,
      isMobile: true,
      error: nonceRes.error || 'Replay attack detected: Transaction nonce has already been consumed.',
      status: 403,
    };
  }

  // 4. Resolve the cryptographic secret for this transaction
  const secret = await resolveRequestSecret(request);

  // 5. Build canonical representation: METHOD\nPATH\nQUERY\nTIMESTAMP\nNONCE\nBODY_HASH
  const method = request.method.toUpperCase();
  const rawPathname = request.nextUrl.pathname;
  const pathname = rawPathname.length > 1 ? rawPathname.replace(/\/+$/, '') : rawPathname;
  const search = request.nextUrl.search ? request.nextUrl.search.replace(/^\?/, '') : '';

  const candidateCanonicals = Array.from(
    new Set([
      `${method}\n${pathname}\n${search}\n${timestamp}\n${nonce}\n${bodyHash}`,
      `${method}\n${rawPathname}\n${search}\n${timestamp}\n${nonce}\n${bodyHash}`,
    ])
  );

  const candidateSecrets = Array.from(
    new Set(
      [
        secret,
        process.env.SERVER_MASTER_TRANSACTION_SECRET,
        process.env.API_TRANSACTION_SECRET,
        process.env.JWT_SECRET,
      ].filter((s): s is string => Boolean(s && typeof s === 'string' && s.trim().length > 0))
    )
  );

  let matchedSecret: string | null = null;

  try {
    const signatureBuffer = hexToBytes(signature);

    for (const canonical of candidateCanonicals) {
      for (const candidate of candidateSecrets) {
        const expectedSignature = await computeHmacSha256(canonical, candidate);
        const expectedBuffer = hexToBytes(expectedSignature);
        if (timingSafeEqual(signatureBuffer, expectedBuffer)) {
          matchedSecret = candidate;
          break;
        }
      }
      if (matchedSecret) break;
    }
  } catch (err) {
    return {
      valid: false,
      isMobile: true,
      error: 'Malformed transaction signature format.',
      status: 400,
    };
  }

  if (!matchedSecret) {
    console.warn(`[SECURITY/HMAC_MISMATCH] Signature mismatch for ${method} ${pathname}`);
    return {
      valid: false,
      isMobile: true,
      error: 'Invalid transaction signature: HMAC-SHA256 signature mismatch.',
      status: 403,
    };
  }

  return {
    valid: true,
    isMobile: true,
    nonce,
    timestamp,
    resolvedSecret: matchedSecret,
  };
}

/**
 * Generates an HMAC-SHA256 response signature covering HTTP status, timestamp, request nonce, and body hash.
 */
export async function generateResponseSignature(
  status: number,
  timestamp: string,
  requestNonce: string,
  bodyBytes: Uint8Array,
  signingSecret: string
): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bodyBytes as any);
  const responseBodyHash = bufferToHex(digest);
  const canonical = `${status}\n${timestamp}\n${requestNonce}\n${responseBodyHash}`;
  return computeHmacSha256(canonical, signingSecret);
}

/**
 * Creates an authoritative JSON response signed with HMAC-SHA256 for mobile clients.
 */
export async function secureJsonResponse(
  request: Request | NextRequest,
  data: any,
  init?: ResponseInit,
  explicitSecret?: string
): Promise<NextResponse> {
  const jsonString = JSON.stringify(data);
  const bodyBytes = new TextEncoder().encode(jsonString);

  const clientHeader = request.headers.get('x-pertap-client');
  const incomingSignature = request.headers.get('x-pertap-signature');
  const isMobile = clientHeader?.toLowerCase().startsWith('mobile-') || Boolean(incomingSignature);

  const headers = new Headers(init?.headers);
  headers.set('content-type', 'application/json');

  if (isMobile) {
    const requestNonce = request.headers.get('x-pertap-nonce') || generateSecureNonce();
    const responseTimestamp = Date.now().toString();
    const signingSecret = explicitSecret || (await resolveRequestSecret(request));

    const signature = await generateResponseSignature(
      init?.status || 200,
      responseTimestamp,
      requestNonce,
      bodyBytes,
      signingSecret
    );

    headers.set('x-pertap-response-signature', signature);
    headers.set('x-pertap-response-timestamp', responseTimestamp);
  }

  return new NextResponse(jsonString, {
    ...init,
    headers,
  });
}
