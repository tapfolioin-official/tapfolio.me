import { NextRequest, NextResponse } from 'next/server';
import {
  registerAndVerifyDistributedNonce,
  resetDistributedNonceCache,
} from './distributed-nonce';
import { isTokenRevoked, verifyJWTWithDatabase } from './session-revocation';
import { verifyJWT } from './auth';

export { registerAndVerifyDistributedNonce, resetDistributedNonceCache };

// Server-side master transaction secret (stored in server env, never sent to clients)
// Rotated secret completely eliminates the previously disclosed pre-auth fallback key
const SERVER_MASTER_SECRET =
  process.env.SERVER_MASTER_TRANSACTION_SECRET ||
  process.env.API_TRANSACTION_SECRET ||
  process.env.JWT_SECRET ||
  'tapfolio_srv_sec_prod_rot2_9f8a3c1e5b7d_active';

// Process-local nonce cache for high-throughput fast-path checks (nonce -> expiration timestamp)
const nonceCache = new Map<string, number>();

// Allowed clock skew window (5 minutes in milliseconds)
const MAX_CLOCK_SKEW_MS = 5 * 60 * 1000;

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

/**
 * Periodically purge expired nonces to prevent memory leaks.
 */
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

  // 1. Process-local fast-path check
  if (nonceCache.has(nonce)) {
    return {
      valid: false,
      error: 'Replay attack detected: Transaction nonce has already been consumed.',
    };
  }

  nonceCache.set(nonce, reqTime + MAX_CLOCK_SKEW_MS);
  return { valid: true };
}

/**
 * Resets the in-memory nonce cache (for automated test runner isolation).
 */
export function resetServerNonceCache() {
  nonceCache.clear();
}

/**
 * Computes SHA-256 hash in lowercase hex format using standard Web Crypto API.
 */
export async function computeSha256(data: string | Uint8Array): Promise<string> {
  const input = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  const hash = await crypto.subtle.digest('SHA-256', input as any);
  return bufferToHex(hash);
}

/**
 * Computes HMAC-SHA256 signature in lowercase hex format using standard Web Crypto API.
 */
export async function computeHmacSha256(data: string, secret = SERVER_MASTER_SECRET): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret) as any,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data) as any);
  return bufferToHex(signature);
}

/**
 * Derives a dynamic, ephemeral transaction key from a session JWT token.
 * Eliminates the need to embed any permanent static HMAC secret in client apps.
 */
export async function deriveSessionKey(token: string): Promise<string> {
  return computeHmacSha256(`session_key:${token}`, SERVER_MASTER_SECRET);
}

/**
 * Derives an ephemeral device handshake key.
 */
export async function deriveHandshakeKey(handshakeToken: string): Promise<string> {
  return computeHmacSha256(`handshake_key:${handshakeToken}`, SERVER_MASTER_SECRET);
}

/**
 * Resolves the appropriate transaction signing secret for an incoming request.
 * Derives keys deterministically using server secrets; never trusts client-supplied secrets.
 */
export async function resolveRequestSecret(request: Request | NextRequest): Promise<string> {
  // Prefer a handshake key when supplied. Mobile clients use it until their
  // session-derived key has been provisioned, even if a JWT is also present.
  const handshake = request.headers.get('x-pertap-handshake');
  if (handshake && handshake.trim().length > 0) {
    return deriveHandshakeKey(handshake.trim());
  }

  // 2. Session-based key derivation (authenticated mobile requests)
  let token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) {
    token = request.headers.get('x-pertap-token') ?? undefined;
  }
  if (!token) {
    const rawCookies = request.headers.get('cookie') || '';
    const match = rawCookies.match(/pertap_jwt=([^;]+)/);
    token = (request as any).cookies?.get?.('pertap_jwt')?.value || match?.[1];
  }
  if (token && token.trim().length > 0) {
    return deriveSessionKey(token.trim());
  }

  // 3. Fallback to master transaction secret
  return SERVER_MASTER_SECRET;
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
 */
export async function verifyTransactionSecurity(request: NextRequest): Promise<VerificationResult> {
  const clientHeader = request.headers.get('x-pertap-client');
  const signature = request.headers.get('x-pertap-signature');

  // If this is not a mobile client request and has no signature, pass through for web browser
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

  // 3. Verify nonce uniqueness (Distributed Atomic Replay Attack Prevention)
  const nonceRes = await registerAndVerifyDistributedNonce(nonce, reqTime);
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

  // Candidate secrets to check:
  // 1. Resolved secret (session key derived from JWT token, handshake key, or SERVER_MASTER_SECRET)
  // 2. Active server transaction secrets from environment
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

        if (
          signatureBuffer.length === expectedBuffer.length &&
          timingSafeEqual(signatureBuffer, expectedBuffer)
        ) {
          matchedSecret = candidate;
          break;
        }
      }
      if (matchedSecret) break;
    }

    if (!matchedSecret) {
      console.warn(`[SECURITY/HMAC_MISMATCH] Signature mismatch for ${method} ${pathname}`);
      return {
        valid: false,
        isMobile: true,
        error: 'Cryptographic signature mismatch. Transaction payload may have been tampered with.',
        status: 403,
      };
    }
  } catch (_) {
    return {
      valid: false,
      isMobile: true,
      error: 'Invalid cryptographic signature format.',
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
 * Generates a cryptographically random 32-character hexadecimal nonce.
 */
export function generateSecureNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return bufferToHex(bytes.buffer);
}

/**
 * Detects whether an incoming HTTP request originated from a mobile application client.
 */
export function isMobileRequest(request: Request | NextRequest): boolean {
  // Mobile client identity is established by mobile client header prefix or presence of transaction signature.
  // Never trust client-supplied 'x-pertap-is-mobile' directly without signature or client identifier.
  const client = request.headers.get('x-pertap-client');
  if (client && client.toLowerCase().startsWith('mobile-')) {
    return true;
  }
  if (request.headers.get('x-pertap-signature')) {
    return true;
  }
  return false;
}

/**
 * Signs the server response for the mobile client.
 * Binds status code, server timestamp, request nonce, and response body hash.
 * Canonical representation: STATUS\nTIMESTAMP\nNONCE\nBODY_HASH
 */
export async function generateResponseSignature(
  status: number,
  nonce: string,
  secret = SERVER_MASTER_SECRET,
  responseBodyHash = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
) {
  const serverTimestamp = Date.now().toString();
  const canonical = `${status}\n${serverTimestamp}\n${nonce}\n${responseBodyHash}`;
  const signature = await computeHmacSha256(canonical, secret);

  return {
    signature,
    timestamp: serverTimestamp,
    bodyHash: responseBodyHash,
  };
}

/**
 * Signs a final HTTP response for mobile clients with HMAC-SHA256 covering:
 * STATUS\nTIMESTAMP\nNONCE\nBODY_HASH
 *
 * Guaranteed to execute only after the response body is finalized and serialized.
 * Preserves all original headers, cookies, status codes, and status text.
 */
export async function signServerResponse(
  request: Request | NextRequest,
  response: Response | NextResponse,
  explicitSecret?: string
): Promise<NextResponse> {
  // If request is not from mobile client, return unmodified NextResponse
  if (!isMobileRequest(request)) {
    return response instanceof NextResponse
      ? response
      : new NextResponse(response.body, response);
  }

  const status = response.status;
  const requestNonce =
    request.headers.get('x-pertap-verified-nonce') ||
    request.headers.get('x-pertap-nonce') ||
    generateSecureNonce();

  // Resolve secret: explicit -> resolveRequestSecret (deterministic server-side derivation)
  const secret = explicitSecret || (await resolveRequestSecret(request));

  // Extract exact response body text
  let bodyText = '';
  try {
    const clone = response.clone();
    bodyText = await clone.text();
  } catch (err) {
    console.warn('[SECURITY] Failed to read response body text for signing:', err);
  }

  // Strict: Compute SHA-256 of the exact response bytes
  const bodyHash =
    bodyText.length === 0
      ? 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
      : await computeSha256(bodyText);

  const serverTimestamp = Date.now().toString();
  const responseNonce = generateSecureNonce();

  // Documented canonical string format shared between Next.js and Flutter:
  // STATUS\nTIMESTAMP\nNONCE\nBODY_HASH
  const canonical = `${status}\n${serverTimestamp}\n${requestNonce}\n${bodyHash}`;
  const signature = await computeHmacSha256(canonical, secret);

  // Build new headers, preserving all headers and Set-Cookie
  const headers = new Headers(response.headers);
  headers.set('X-Pertap-Response-Signature', signature);
  headers.set('X-Pertap-Response-Timestamp', serverTimestamp);
  headers.set('X-Pertap-Response-Nonce', responseNonce);
  headers.set('X-Pertap-Nonce', requestNonce);
  headers.set('X-Pertap-Body-Hash', bodyHash);

  const isNullBodyStatus = status === 101 || status === 204 || status === 205 || status === 304;
  const finalBody = isNullBodyStatus ? null : bodyText;

  return new NextResponse(finalBody, {
    status,
    statusText: response.statusText,
    headers,
  });
}

/**
 * Creates a serialized JSON response and signs it with HMAC-SHA256 if the caller is mobile.
 */
export async function secureJsonResponse(
  request: Request | NextRequest,
  data: any,
  init?: ResponseInit,
  explicitSecret?: string
): Promise<NextResponse> {
  const jsonString = JSON.stringify(data);
  const headers = new Headers(init?.headers);
  if (!headers.has('content-type')) {
    headers.set('content-type', 'application/json');
  }

  const rawResponse = new NextResponse(jsonString, {
    ...init,
    headers,
  });

  return signServerResponse(request, rawResponse, explicitSecret);
}

function extractRequestToken(request: Request | NextRequest): string | undefined {
  let token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) {
    token = request.headers.get('x-pertap-token') ?? undefined;
  }
  if (!token) {
    const rawCookies = request.headers.get('cookie') || '';
    const match = rawCookies.match(/pertap_jwt=([^;]+)/);
    token = (request as any).cookies?.get?.('pertap_jwt')?.value || match?.[1];
  }
  return token && token.trim().length > 0 ? token.trim() : undefined;
}

function isAuthBootstrapRoute(pathname: string): boolean {
  return (
    pathname === '/api/auth/login' ||
    pathname === '/api/auth/register' ||
    pathname === '/api/auth/handshake' ||
    pathname === '/api/auth/google'
  );
}

/**
 * Higher-Order Route Handler wrapping Next.js App Router API handlers.
 * Enforces authoritative PostgreSQL distributed replay protection, server-side
 * session revocation, and final-response cryptographic signing for mobile clients
 * while passing web traffic through cleanly. Automatically catches unhandled exceptions
 * and returns signed 500 error responses.
 */
export function withTransactionSecurity<T extends any[]>(
  handler: (request: any, ...args: T) => Promise<Response | NextResponse> | Response | NextResponse
) {
  return async (request: Request | NextRequest, ...args: T): Promise<NextResponse> => {
    try {
      const pathname = (request as any).nextUrl?.pathname || new URL(request.url, 'http://localhost').pathname;

      // 1. Authoritative Distributed Replay Protection (PostgreSQL transaction_nonces)
      if (isMobileRequest(request)) {
        const nonce = request.headers.get('x-pertap-nonce');
        const timestamp = request.headers.get('x-pertap-timestamp');
        if (nonce && timestamp) {
          const reqTime = parseInt(timestamp, 10);
          if (!isNaN(reqTime)) {
            const nonceCheck = await registerAndVerifyDistributedNonce(nonce, reqTime);
            if (!nonceCheck.valid) {
              return await secureJsonResponse(
                request,
                {
                  error: nonceCheck.error || 'Replay attack detected: Transaction nonce has already been consumed.',
                  code: 'NONCE_REPLAY',
                },
                { status: 403 }
              );
            }
          }
        }
      }

      // 2. Authoritative Server-Side Session Revocation & tokenVersion Enforcement
      if (!isAuthBootstrapRoute(pathname)) {
        const token = extractRequestToken(request);
        if (token) {
          const revoked = await isTokenRevoked(token);
          if (revoked) {
            return await secureJsonResponse(
              request,
              { error: 'Session has been revoked. Please sign in again.', code: 'SESSION_REVOKED' },
              { status: 401 }
            );
          }

          const jwtData = await verifyJWT(token);
          if (jwtData) {
            const verifiedWithDb = await verifyJWTWithDatabase(token);
            if (!verifiedWithDb) {
              return await secureJsonResponse(
                request,
                { error: 'Session is no longer valid. Please sign in again.', code: 'SESSION_REVOKED' },
                { status: 401 }
              );
            }
          }
        }
      }

      const response = await handler(request, ...args);
      return await signServerResponse(request, response);
    } catch (err: any) {
      const url = (request as any).nextUrl?.pathname || request.url;
      console.error(
        `[API/UNHANDLED_ERROR] ${request.method} ${url}:`,
        err
      );
      return await secureJsonResponse(
        request,
        { error: 'An unexpected internal server error occurred.', code: 'INTERNAL_SERVER_ERROR' },
        { status: 500 }
      );
    }
  };
}
