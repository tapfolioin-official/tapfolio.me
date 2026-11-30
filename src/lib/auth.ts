import { SignJWT, jwtVerify } from 'jose';
import prisma from './db';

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

// In-memory revocation cache for instant O(1) checks before DB lookup
const localRevocationCache = new Set<string>();

/**
 * Computes deterministic SHA-256 hash of a JWT for secure database indexing.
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
 */
export async function signJWT(payload: JWTPayloadData) {
  const jti = crypto.randomUUID();

  // If tokenVersion is not explicitly supplied, fetch current version from database
  let tokenVersion = payload.tokenVersion;
  if (tokenVersion === undefined && payload.userId) {
    try {
      const user = await prisma.user.findUnique({
        where: { id: payload.userId },
        select: { tokenVersion: true },
      });
      tokenVersion = user?.tokenVersion ?? 0;
    } catch (_) {
      tokenVersion = 0;
    }
  }

  const tokenPayload: Record<string, unknown> = {
    ...payload,
    tokenVersion: tokenVersion ?? 0,
    jti,
  };

  return new SignJWT(tokenPayload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(SECRET);
}

/**
 * Revokes a specific token server-side (e.g. upon user logout).
 * Records token hash in PostgreSQL `revoked_tokens` table and local cache.
 */
export async function revokeToken(
  token: string,
  userId?: number,
  reason = 'LOGOUT',
  expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
): Promise<void> {
  if (!token || token.trim().length === 0) return;
  const tokenHash = await hashToken(token);
  localRevocationCache.add(tokenHash);

  try {
    await prisma.revokedToken.upsert({
      where: { tokenHash },
      update: { reason, expiresAt },
      create: {
        tokenHash,
        userId,
        reason,
        expiresAt,
      },
    });

    // Also mark active session in session_history as ended if exists
    if (userId) {
      await prisma.sessionHistory.updateMany({
        where: { userId, token: tokenHash, active: true },
        data: { active: false, endedAt: new Date() },
      }).catch(() => {});
    }
  } catch (err) {
    console.warn('[AUTH/REVOCATION] Error recording revoked token to DB:', err);
  }
}

/**
 * Instantly revokes ALL active sessions for a user (e.g. after password reset or account compromise).
 * Increments `tokenVersion` on User model atomically.
 */
export async function revokeAllUserSessions(userId: number): Promise<void> {
  try {
    await prisma.user.update({
      where: { id: userId },
      data: {
        tokenVersion: { increment: 1 },
        passwordChangedAt: new Date(),
      },
    });

    // Terminate all sessions in session_history
    await prisma.sessionHistory.updateMany({
      where: { userId, active: true },
      data: { active: false, endedAt: new Date() },
    }).catch(() => {});

    console.log(`[AUTH/REVOCATION] All sessions revoked for userId=${userId}`);
  } catch (err) {
    console.error(`[AUTH/REVOCATION] Error revoking all sessions for user ${userId}:`, err);
  }
}

/**
 * Checks whether a token has been explicitly revoked on the server.
 */
export async function isTokenRevoked(token: string): Promise<boolean> {
  const tokenHash = await hashToken(token);
  if (localRevocationCache.has(tokenHash)) {
    return true;
  }

  try {
    const revoked = await prisma.revokedToken.findUnique({
      where: { tokenHash },
      select: { id: true },
    });
    if (revoked) {
      localRevocationCache.add(tokenHash);
      return true;
    }
  } catch (_) {
    // If DB is temporarily unavailable, allow local check to proceed
  }

  return false;
}

/**
 * Rigorously verifies a JWT token:
 * 1. Cryptographic HMAC-SHA256 signature and unexpired time.
 * 2. Checks server-side revocation in `revoked_tokens` table.
 * 3. Verifies `tokenVersion` matches the current active user version in the database.
 */
export async function verifyJWT(token: string, options: { checkDatabase?: boolean } = {}) {
  try {
    const { payload } = await jwtVerify(token, SECRET);
    const jwtData = payload as unknown as JWTPayloadData;

    // Check server-side revocation list
    const revoked = await isTokenRevoked(token);
    if (revoked) {
      return null;
    }

    // Optional or default deep database user check
    if (options.checkDatabase !== false && jwtData.userId) {
      try {
        const user = await prisma.user.findUnique({
          where: { id: jwtData.userId },
          select: { id: true, tokenVersion: true },
        });

        // If user deleted from DB, token is immediately invalid
        if (!user) {
          return null;
        }

        // If user's tokenVersion was incremented (e.g. password reset), token is invalid
        if (
          jwtData.tokenVersion !== undefined &&
          user.tokenVersion !== undefined &&
          jwtData.tokenVersion !== user.tokenVersion
        ) {
          return null;
        }
      } catch (_) {
        // If DB check fails transiently, fall back to valid cryptographic payload
      }
    }

    return jwtData;
  } catch (error) {
    return null;
  }
}
