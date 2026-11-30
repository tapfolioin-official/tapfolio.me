/**
 * TAPFOLIO — Distributed Session Revocation & Database Verification Service
 *
 * Runs exclusively in the Node.js runtime environment (API routes & backend services).
 * Tracks token revocation in PostgreSQL `revoked_tokens` table and checks user `tokenVersion`.
 */

import prisma from './db';
import { hashToken, verifyJWT, JWTPayloadData } from './auth';

// In-memory revocation cache for instant O(1) checks before DB lookup
const localRevocationCache = new Set<string>();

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
 * Instantly revokes ALL active sessions for a user (e.g. after password reset, account compromise, or SOC action).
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
 * Rigorously verifies a JWT token in Node.js runtime against the database:
 * 1. Cryptographic HMAC-SHA256 signature and unexpired time.
 * 2. Checks server-side revocation in `revoked_tokens` table.
 * 3. Verifies `tokenVersion` matches the current active user version in the database.
 */
export async function verifyJWTWithDatabase(token: string): Promise<JWTPayloadData | null> {
  const jwtData = await verifyJWT(token);
  if (!jwtData) return null;

  // Check server-side revocation list
  const revoked = await isTokenRevoked(token);
  if (revoked) {
    return null;
  }

  // Deep database user check
  if (jwtData.userId) {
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
}
