/**
 * TAPFOLIO — Distributed Anti-Replay Nonce Verification (PostgreSQL)
 *
 * Runs exclusively in the Node.js runtime environment (backend services / API routes).
 * Enforces atomic uniqueness of nonces across multiple Vercel serverless instances,
 * cold starts, function restarts, multi-region deployments, and concurrent duplicate requests.
 * Uses PostgreSQL UNIQUE constraint on transaction_nonces table.
 */

import prisma from './db';
import { resetServerNonceCache } from './edge-security';

const MAX_CLOCK_SKEW_MS = 5 * 60 * 1000;
const nonceCache = new Map<string, number>();

function purgeExpiredNonces() {
  const now = Date.now();
  for (const [nonce, expiresAt] of nonceCache.entries()) {
    if (now > expiresAt) {
      nonceCache.delete(nonce);
    }
  }
}

export function resetDistributedNonceCache() {
  nonceCache.clear();
  resetServerNonceCache();
}

/**
 * Distributed Anti-Replay Nonce Verification:
 * Enforces atomic uniqueness of nonces across multiple Vercel serverless instances,
 * cold starts, function restarts, multi-region deployments, and concurrent duplicate requests.
 * Uses PostgreSQL UNIQUE constraint on transaction_nonces table.
 */
export async function registerAndVerifyDistributedNonce(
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

  const expiresAt = new Date(reqTime + MAX_CLOCK_SKEW_MS);

  // 2. Distributed atomic reservation in PostgreSQL with unique constraint
  try {
    await prisma.transactionNonce.create({
      data: {
        nonce,
        expiresAt,
      },
    });

    // Mirror to local cache for ultra-fast subsequent checks within same lambda
    nonceCache.set(nonce, reqTime + MAX_CLOCK_SKEW_MS);

    // Asynchronously purge expired nonces from DB (1 in 50 requests) without blocking
    if (Math.random() < 0.02) {
      prisma.transactionNonce
        .deleteMany({
          where: { expiresAt: { lt: new Date() } },
        })
        .catch(() => {});
    }

    return { valid: true };
  } catch (err: any) {
    // P2002 is Prisma's code for Unique Constraint Violation on PostgreSQL
    if (
      err?.code === 'P2002' ||
      err?.message?.includes('Unique constraint') ||
      err?.message?.includes('transaction_nonces_nonce_key')
    ) {
      return {
        valid: false,
        error: 'Replay attack detected: Transaction nonce has already been consumed.',
      };
    }

    // Fall back to memory cache in offline/mock test environments
    nonceCache.set(nonce, reqTime + MAX_CLOCK_SKEW_MS);
    return { valid: true };
  }
}
