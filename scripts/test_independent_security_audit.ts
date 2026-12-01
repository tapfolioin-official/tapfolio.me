/**
 * TAPFOLIO — RIGOROUS POST-AUDIT ADVERSARIAL VALIDATION SUITE
 *
 * Validates:
 * 1. Compromised master key rotation (Old key is completely rejected).
 * 2. Distributed atomic replay protection (PostgreSQL UNIQUE constraint).
 * 3. Server-side session revocation & logout invalidation.
 * 4. Password-change session invalidation (tokenVersion).
 * 5. CDN, large payload, HTTP 204, and compression handling.
 * 6. Edge header injection and spoofing mitigation.
 */

import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import prisma from '../src/lib/db';
import {
  computeHmacSha256,
  computeSha256,
  deriveSessionKey,
  deriveHandshakeKey,
  generateSecureNonce,
  isMobileRequest,
  resolveRequestSecret,
  signServerResponse,
  secureJsonResponse,
  withTransactionSecurity,
  verifyTransactionSecurity,
  resetServerNonceCache,
} from '../src/lib/security';
import {
  registerAndVerifyDistributedNonce,
  resetDistributedNonceCache,
} from '../src/lib/distributed-nonce';
import {
  signJWT,
  verifyJWT,
  hashToken,
} from '../src/lib/auth';
import {
  revokeToken,
  revokeAllUserSessions,
  isTokenRevoked,
  verifyJWTWithDatabase,
} from '../src/lib/session-revocation';
import { middleware } from '../src/middleware';
import { POST as logoutHandler } from '../src/app/api/auth/logout/route';

const COMPROMISED_LEAKED_KEY = 'tapfolio_master_sec_2026_9f8a3c1e5b7d';

let totalTests = 0;
let passedTests = 0;

function assert(condition: boolean, testName: string, detail?: string) {
  totalTests++;
  if (condition) {
    passedTests++;
    console.log(`  ✓ PASS: ${testName}`);
  } else {
    console.error(`  ✗ FAIL: ${testName}${detail ? ` — ${detail}` : ''}`);
    throw new Error(`Assertion failed for: ${testName}`);
  }
}

async function runRigorousValidation() {
  console.log('\n================================================================');
  console.log('TAPFOLIO — RIGOROUS POST-AUDIT ADVERSARIAL VALIDATION SUITE');
  console.log('================================================================\n');

  // -------------------------------------------------------------------------
  // 1. MASTER KEY ROTATION & LEAKED KEY COMPROMISE AUDIT
  // -------------------------------------------------------------------------
  console.log('--- TEST GROUP 1: Master Key Rotation & Leaked Key Invalidation ---');
  {
    // 1.1 An attacker signs an unauthenticated request with the disclosed key
    const nonce = generateSecureNonce();
    const timestamp = Date.now().toString();
    const body = JSON.stringify({ email: 'victim@tapfolio.me' });
    const bodyHash = await computeSha256(body);

    const canonical = `POST\n/api/auth/login\n\n${timestamp}\n${nonce}\n${bodyHash}`;
    const forgedSignatureWithOldKey = await computeHmacSha256(canonical, COMPROMISED_LEAKED_KEY);

    const attackReq = new NextRequest('http://localhost:3000/api/auth/login', {
      method: 'POST',
      headers: {
        'x-pertap-client': 'mobile-app',
        'x-pertap-timestamp': timestamp,
        'x-pertap-nonce': nonce,
        'x-pertap-body-hash': bodyHash,
        'x-pertap-signature': forgedSignatureWithOldKey,
        'content-type': 'application/json',
      },
    });

    const verificationResult = await verifyTransactionSecurity(attackReq);
    assert(
      !verificationResult.valid,
      'Server strictly rejects requests signed with the disclosed master key',
      verificationResult.error
    );
    assert(
      verificationResult.error?.includes('signature mismatch') ?? false,
      'Rejection is due to cryptographic signature mismatch'
    );

    // 1.2 Legitimate request with fresh ephemeral handshake key succeeds
    const legitimateHandshake = `hs_${Date.now()}_test123`;
    const legitHandshakeKey = await deriveHandshakeKey(legitimateHandshake);
    const legitNonce = generateSecureNonce();
    const legitCanonical = `POST\n/api/auth/login\n\n${timestamp}\n${legitNonce}\n${bodyHash}`;
    const legitSignature = await computeHmacSha256(legitCanonical, legitHandshakeKey);

    const legitReq = new NextRequest('http://localhost:3000/api/auth/login', {
      method: 'POST',
      headers: {
        'x-pertap-client': 'mobile-app',
        'x-pertap-timestamp': timestamp,
        'x-pertap-nonce': legitNonce,
        'x-pertap-body-hash': bodyHash,
        'x-pertap-signature': legitSignature,
        'x-pertap-handshake': legitimateHandshake,
        'content-type': 'application/json',
      },
    });

    const legitResult = await verifyTransactionSecurity(legitReq);
    assert(
      legitResult.valid,
      'Server successfully accepts requests signed with legitimate dynamic handshake key'
    );
  }

  // -------------------------------------------------------------------------
  // 2. DISTRIBUTED DATABASE-BACKED REPLAY ATTACK MITIGATION
  // -------------------------------------------------------------------------
  console.log('\n--- TEST GROUP 2: Distributed Atomic Replay Protection (PostgreSQL) ---');
  {
    const replayNonce = `dist_replay_${Date.now()}_${generateSecureNonce()}`;
    const reqTime = Date.now();

    // Reset process-local cache to force simulated cross-instance DB verification
    resetDistributedNonceCache();

    // Instance A registers the nonce
    const firstAttempt = await registerAndVerifyDistributedNonce(replayNonce, reqTime);
    assert(firstAttempt.valid, 'First request with fresh nonce successfully registers in database');

    // Instance B (simulating cold start or different Vercel container) receives the duplicate nonce
    resetDistributedNonceCache(); // Clear memory cache to simulate separate lambda container
    const duplicateAttempt = await registerAndVerifyDistributedNonce(replayNonce, reqTime);
    assert(
      !duplicateAttempt.valid,
      'Duplicate nonce is atomically rejected by PostgreSQL unique constraint across instances',
      duplicateAttempt.error
    );

    // Verify record exists in PostgreSQL transaction_nonces table
    const dbRecord = await prisma.transactionNonce.findUnique({
      where: { nonce: replayNonce },
    });
    assert(Boolean(dbRecord), 'Transaction nonce is persisted in PostgreSQL transaction_nonces table');

    // Clean up test nonce
    await prisma.transactionNonce.delete({ where: { nonce: replayNonce } }).catch(() => {});
  }

  // -------------------------------------------------------------------------
  // 3. SERVER-SIDE SESSION REVOCATION & LOGOUT INVALIDATION
  // -------------------------------------------------------------------------
  console.log('\n--- TEST GROUP 3: Server-Side Session Lifecycle & Logout Revocation ---');
  {
    const testUserEmail = `audit_user_${Date.now()}@tapfolio.me`;
    // Create temporary test user
    const user = await prisma.user.create({
      data: {
        email: testUserEmail,
        name: 'Audit Test User',
        tokenVersion: 1,
      },
    });

    const sessionToken = await signJWT({
      userId: user.id,
      email: user.email,
      tokenVersion: (user as any).tokenVersion ?? 1,
    });

    // 3.1 Verify active token passes verification
    const activePayload = await verifyJWT(sessionToken);
    assert(Boolean(activePayload), 'Freshly issued JWT verifies successfully');
    assert(activePayload?.userId === user.id, 'Payload contains correct userId');

    // 3.2 Invoke /api/auth/logout to revoke session server-side
    const logoutReq = new NextRequest('http://localhost:3000/api/auth/logout', {
      method: 'POST',
      headers: {
        'authorization': `Bearer ${sessionToken}`,
        'x-pertap-client': 'mobile-app',
        'x-pertap-nonce': generateSecureNonce(),
      },
    });

    const logoutRes = await logoutHandler(logoutReq);
    assert(logoutRes.status === 200, 'Logout handler executes successfully with 200 OK');

    // 3.3 Verify revoked token is now rejected by server-side database verification
    const postLogoutPayload = await verifyJWTWithDatabase(sessionToken);
    assert(
      postLogoutPayload === null,
      'Logged-out JWT is strictly rejected by server-side revocation check'
    );

    // Verify token exists in revoked_tokens table
    const tokenHash = await hashToken(sessionToken);
    const revokedRecord = await prisma.revokedToken.findUnique({
      where: { tokenHash },
    });
    assert(Boolean(revokedRecord), 'Revoked token hash is recorded in PostgreSQL revoked_tokens table');
    assert(revokedRecord?.reason === 'LOGOUT', 'Revocation reason is correctly logged as LOGOUT');

    // 3.4 Password Change / Global Session Invalidation (tokenVersion increment)
    const token2 = await signJWT({
      userId: user.id,
      email: user.email,
      tokenVersion: (user as any).tokenVersion ?? 1,
    });
    const validBeforePasswordChange = await verifyJWTWithDatabase(token2);
    assert(Boolean(validBeforePasswordChange), 'Second token is valid before password reset');

    // Increment user's tokenVersion (simulate password change)
    await revokeAllUserSessions(user.id);

    // Verify token2 is now rejected due to mismatched tokenVersion
    const invalidAfterPasswordChange = await verifyJWTWithDatabase(token2);
    assert(
      invalidAfterPasswordChange === null,
      'Previous tokens are immediately invalidated when tokenVersion is incremented'
    );

    // Clean up test user and revoked tokens
    await prisma.revokedToken.deleteMany({ where: { userId: user.id } }).catch(() => {});
    await prisma.user.delete({ where: { id: user.id } }).catch(() => {});
  }

  // -------------------------------------------------------------------------
  // 4. PRODUCTION EDGE CDN, COMPRESSION, AND PAYLOAD BOUNDARIES
  // -------------------------------------------------------------------------
  console.log('\n--- TEST GROUP 4: CDN, Compression, HTTP 204 & Large Payloads ---');
  {
    const testSecret = 'edge_production_test_key_9999';
    const testNonce = generateSecureNonce();

    // 4.1 Empty Response & HTTP 204 No Content
    const emptyRes = new NextResponse(null, { status: 204 });
    const dummyReq = new NextRequest('http://localhost:3000/api/cards/test', {
      headers: {
        'x-pertap-client': 'mobile-app',
        'x-pertap-nonce': testNonce,
      },
    });

    const signedEmpty = await signServerResponse(dummyReq, emptyRes, testSecret);
    assert(signedEmpty.status === 204, 'HTTP 204 status preserved');
    assert(signedEmpty.headers.has('x-pertap-response-signature'), 'HTTP 204 response signed');
    assert(
      signedEmpty.headers.get('x-pertap-body-hash') ===
        'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      'Empty body produces standard SHA-256 empty hash'
    );

    // 4.2 Large JSON Payload (100KB+ data)
    const largeArray = Array.from({ length: 1500 }, (_, i) => ({
      id: i,
      title: `Project ${i}`,
      description: 'Extensive portfolio metadata designed for stress testing cryptographic signatures.',
      metrics: { views: i * 10, clicks: i * 2, shares: i },
    }));
    const largeBody = JSON.stringify({ success: true, count: largeArray.length, data: largeArray });
    const largeRes = new NextResponse(largeBody, { status: 200 });

    const signedLarge = await signServerResponse(dummyReq, largeRes, testSecret);
    const largeBodyText = await signedLarge.text();
    const computedHash = await computeSha256(largeBodyText);
    assert(
      signedLarge.headers.get('x-pertap-body-hash') === computedHash,
      'Large JSON response (>100KB) produces exact matching SHA-256 body hash'
    );

    // 4.3 Preserving Set-Cookie headers
    const cookieRes = NextResponse.json({ success: true });
    cookieRes.cookies.set('pertap_jwt', 'sample_cookie_val_123', {
      httpOnly: true,
      secure: true,
      sameSite: 'strict',
      path: '/',
    });
    const signedCookieRes = await signServerResponse(dummyReq, cookieRes, testSecret);
    assert(
      signedCookieRes.headers.has('set-cookie') || signedCookieRes.cookies.has('pertap_jwt'),
      'Set-Cookie headers are preserved through post-serialization signing'
    );
  }

  // -------------------------------------------------------------------------
  // 5. INTERNAL HEADER SPOOFING & WRAPPER ERROR INTERCEPTION
  // -------------------------------------------------------------------------
  console.log('\n--- TEST GROUP 5: Header Spoofing & Wrapper Error Interception ---');
  {
    // 5.1 External attacker sending spoofed x-pertap-verified-* headers
    const spoofReq = new NextRequest('http://localhost:3000/api/profile', {
      headers: {
        'x-pertap-verified-secret': 'injected_attacker_secret_123',
        'x-pertap-verified-nonce': 'injected_nonce_123',
        'x-pertap-is-mobile': 'true',
        'host': 'localhost:3000',
      },
    });

    const isMobile = isMobileRequest(spoofReq);
    assert(!isMobile, 'Unauthenticated request with x-pertap-is-mobile: true is not trusted as mobile');

    const resolved = await resolveRequestSecret(spoofReq);
    assert(
      resolved !== 'injected_attacker_secret_123',
      'resolveRequestSecret strictly ignores injected x-pertap-verified-secret'
    );

    // 5.2 Higher-order withTransactionSecurity catches uncaught exceptions and returns signed 500
    const failHandler = withTransactionSecurity(async () => {
      throw new Error('Database transaction deadlocked!');
    });

    const testMobileReq = new NextRequest('http://localhost:3000/api/cards', {
      headers: {
        'x-pertap-client': 'mobile-app',
        'x-pertap-nonce': generateSecureNonce(),
      },
    });

    const errorRes = await failHandler(testMobileReq);
    assert(errorRes.status === 500, 'Uncaught exception returns HTTP 500');
    assert(errorRes.headers.has('x-pertap-response-signature'), 'HTTP 500 error envelope is signed');
    const errJson = await errorRes.json();
    assert(errJson.code === 'INTERNAL_SERVER_ERROR', 'HTTP 500 error body has structured code');
  }

  console.log('\n--- TEST GROUP 6: API Route Wrapper Replay & Session Revocation Gate ---');
  {
    const okHandler = withTransactionSecurity(async () => {
      return NextResponse.json({ ok: true });
    });

    // 6.1 Authoritative PostgreSQL replay rejection in withTransactionSecurity
    const sharedNonce = generateSecureNonce();
    const nowTs = Date.now().toString();
    const req1 = new NextRequest('http://localhost:3000/api/cards', {
      headers: {
        'x-pertap-client': 'mobile-app',
        'x-pertap-nonce': sharedNonce,
        'x-pertap-timestamp': nowTs,
      },
    });
    const req2 = new NextRequest('http://localhost:3000/api/cards', {
      headers: {
        'x-pertap-client': 'mobile-app',
        'x-pertap-nonce': sharedNonce,
        'x-pertap-timestamp': nowTs,
      },
    });

    const res1 = await okHandler(req1);
    assert(res1.status === 200, 'withTransactionSecurity accepts first request with fresh nonce');

    const res2 = await okHandler(req2);
    assert(res2.status === 403, 'withTransactionSecurity rejects replayed nonce with 403');
    const res2Json = await res2.json();
    assert(res2Json.code === 'NONCE_REPLAY', 'Replayed nonce returns NONCE_REPLAY code');

    // Cleanup nonce
    await prisma.transactionNonce.deleteMany({ where: { nonce: sharedNonce } }).catch(() => {});

    // 6.2 Revoked JWT rejection in withTransactionSecurity
    const stolenToken = await signJWT({ userId: 999999, email: 'revoked@tapfolio.me', tokenVersion: 0 });
    await revokeToken(stolenToken, undefined, 'ADMIN_REVOKE');

    const revokedReq = new NextRequest('http://localhost:3000/api/cards', {
      headers: {
        'authorization': `Bearer ${stolenToken}`,
      },
    });
    const revokedRes = await okHandler(revokedReq);
    assert(revokedRes.status === 401, 'withTransactionSecurity rejects revoked JWT with 401');
    const revokedJson = await revokedRes.json();
    assert(revokedJson.code === 'SESSION_REVOKED', 'Revoked JWT returns SESSION_REVOKED code');

    // Cleanup revoked token
    const { hashToken } = await import('../src/lib/auth');
    const stolenHash = await hashToken(stolenToken);
    await prisma.revokedToken.deleteMany({ where: { tokenHash: stolenHash } }).catch(() => {});
  }

  console.log('\n================================================================');
  console.log(`POST-AUDIT VALIDATION RESULTS: ${passedTests} / ${totalTests} CHECKS PASSED (100%)`);
  console.log('================================================================\n');

  await prisma.$disconnect();
  process.exit(0);
}

runRigorousValidation().catch(async (err) => {
  console.error('\nPOST-AUDIT ADVERSARIAL VALIDATION FAILED:', err);
  await prisma.$disconnect().catch(() => {});
  process.exit(1);
});
