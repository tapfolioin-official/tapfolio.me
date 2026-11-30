import { SignJWT, jwtVerify } from 'jose';

const JWT_SECRET_STRING =
  process.env.JWT_SECRET ||
  process.env.SERVER_MASTER_TRANSACTION_SECRET ||
  'tapfolio_jwt_sec_live_2026_rotated_v2';

const SECRET = new TextEncoder().encode(JWT_SECRET_STRING);

export interface JWTPayloadData {
  userId: number;
  email: string;
  isAdmin?: boolean;
  role?: string;
  permissions?: Record<string, boolean>;
  tokenVersion?: number;
  jti?: string;
}

/**
 * Computes deterministic SHA-256 hash of a JWT for secure indexing.
 * Uses Web Crypto API for full Edge Runtime and Node.js compatibility.
 */
export async function hashToken(token: string): Promise<string> {
  const input = new TextEncoder().encode(token.trim());
  const digest = await crypto.subtle.digest('SHA-256', input as any);
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

/**
 * Signs and issues a new JWT bound to a specific user and tokenVersion.
 * Pure Web Crypto implementation compatible with both Edge and Node.js runtimes.
 */
export async function signJWT(payload: JWTPayloadData) {
  const jti = crypto.randomUUID();

  const tokenPayload: Record<string, unknown> = {
    ...payload,
    tokenVersion: payload.tokenVersion ?? 0,
    jti,
  };

  return new SignJWT(tokenPayload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(SECRET);
}

/**
 * Verifies a JWT token cryptographically using Web Crypto (HS256).
 * Safe for Edge Middleware and browser/server environments without database dependencies.
 */
export async function verifyJWT(
  token: string,
  _options?: { checkDatabase?: boolean }
): Promise<JWTPayloadData | null> {
  try {
    const { payload } = await jwtVerify(token, SECRET);
    return payload as unknown as JWTPayloadData;
  } catch (error) {
    return null;
  }
}
