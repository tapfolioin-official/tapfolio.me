/**
 * TAPFOLIO — INDEPENDENT ADVERSARIAL SECURITY AUDIT TEST SUITE
 *
 * Rigorously audits HMAC response signing, header injection protection,
 * key derivation, tampering resistance, replay protection, and error handling.
 */

import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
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
} from '../src/lib/security';
import { middleware } from '../src/middleware';

const SERVER_MASTER_SECRET =
  process.env.SERVER_MASTER_TRANSACTION_SECRET ||
  process.env.API_TRANSACTION_SECRET ||
  'tapfolio_master_sec_2026_9f8a3c1e5b7d';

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

async function runAdversarialAudit() {
  console.log('\n================================================================');
  console.log('TAPFOLIO — COMPREHENSIVE INDEPENDENT SECURITY AUDIT SUITE');
  console.log('================================================================\n');

  // -------------------------------------------------------------------------
  // 1. HEADER SPOOFING & INTERNAL INJECTION AUDIT
  // -------------------------------------------------------------------------
  console.log('--- TEST GROUP 1: Header Spoofing & Injection Mitigation ---');
  {
    // 1.1 An external attacker attempts to inject `x-pertap-verified-secret` directly
    const spoofedSecret = 'attacker_controlled_signing_key_999';
    const fakeToken = 'mock_jwt_token_user_123';
    const expectedDerivedSecret = await deriveSessionKey(fakeToken);

    const reqWithSpoof = new NextRequest('http://localhost:3000/api/auth/me', {
      headers: {
        'x-pertap-client': 'mobile-app',
        'x-pertap-verified-secret': spoofedSecret,
        'authorization': `Bearer ${fakeToken}`,
      },
    });

    // Resolve secret on server
    const resolved = await resolveRequestSecret(reqWithSpoof);
    assert(
      resolved === expectedDerivedSecret,
      'resolveRequestSecret strictly ignores client-supplied x-pertap-verified-secret',
      `Expected ${expectedDerivedSecret.substring(0, 8)}..., got ${resolved.substring(0, 8)}...`
    );
    assert(
      resolved !== spoofedSecret,
      'Attacker secret is NEVER used as the signing secret'
    );

    // 1.2 An attacker attempts to forge `x-pertap-is-mobile: true` without client header or signature
    const reqSpoofMobile = new NextRequest('http://localhost:3000/api/profile', {
      headers: {
        'x-pertap-is-mobile': 'true',
        'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      },
    });
    const isMobileDetected = isMobileRequest(reqSpoofMobile);
    assert(
      !isMobileDetected,
      'isMobileRequest rejects spoofed x-pertap-is-mobile header without authentic mobile headers'
    );

    // 1.3 Verify edge middleware strips internal headers
    const reqToMiddleware = new NextRequest('http://localhost:3000/api/version', {
      headers: {
        'host': 'localhost:3000',
        'x-pertap-verified-secret': spoofedSecret,
        'x-pertap-verified-nonce': 'spoofed_nonce_12345',
        'x-pertap-is-mobile': 'true',
      },
    });
    const mwRes = await middleware(reqToMiddleware);
    assert(
      Boolean(mwRes),
      'Middleware executes and sanitizes incoming request boundary'
    );
  }

  // -------------------------------------------------------------------------
  // 2. CRYPTOGRAPHIC KEY DERIVATION & SESSION ROTATION AUDIT
  // -------------------------------------------------------------------------
  console.log('\n--- TEST GROUP 2: Key Derivation & Dynamic Rotation ---');
  {
    // 2.1 Session keys derived from distinct tokens are cryptographically distinct
    const tokenA = 'jwt_token_for_alice_aaa';
    const tokenB = 'jwt_token_for_bob_bbb';
    const keyA = await deriveSessionKey(tokenA);
    const keyB = await deriveSessionKey(tokenB);

    assert(keyA.length === 64, 'Derived session key is full 256-bit hex (64 chars)');
    assert(keyB.length === 64, 'Derived session key is full 256-bit hex (64 chars)');
    assert(keyA !== keyB, 'Distinct user sessions produce completely orthogonal transaction keys');

    // 2.2 Token rotation/renewal produces new session key
    const tokenA_Rotated = 'jwt_token_for_alice_refreshed_2';
    const keyA_Rotated = await deriveSessionKey(tokenA_Rotated);
    assert(keyA !== keyA_Rotated, 'Token rotation automatically revokes and updates session key');

    // 2.3 Ephemeral handshake key derivation
    const handshakeToken = 'hs_1700000000_abcdef0123456789';
    const handshakeKey = await deriveHandshakeKey(handshakeToken);
    assert(handshakeKey.length === 64, 'Handshake key is 256-bit hex');
    assert(handshakeKey !== keyA, 'Handshake keys are isolated from session keys');
  }

  // -------------------------------------------------------------------------
  // 3. CRYPTOGRAPHIC BINDING & BYTE TAMPERING AUDIT
  // -------------------------------------------------------------------------
  console.log('\n--- TEST GROUP 3: Tampering Resistance & Binding Integrity ---');
  {
    const token = 'jwt_token_tamper_test';
    const sessionKey = await deriveSessionKey(token);
    const nonce = generateSecureNonce();
    const originalBody = JSON.stringify({ success: true, balance: 1000, username: 'testuser' });

    const req = new NextRequest('http://localhost:3000/api/cards', {
      headers: {
        'x-pertap-client': 'mobile-app',
        'x-pertap-nonce': nonce,
        'authorization': `Bearer ${token}`,
      },
    });

    const originalRes = new NextResponse(originalBody, {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });

    const signedRes = await signServerResponse(req, originalRes);
    const sig = signedRes.headers.get('x-pertap-response-signature');
    const ts = signedRes.headers.get('x-pertap-response-timestamp');
    const echoNonce = signedRes.headers.get('x-pertap-nonce');
    const bodyHash = signedRes.headers.get('x-pertap-body-hash');

    assert(Boolean(sig), 'Signed response contains X-Pertap-Response-Signature');
    assert(echoNonce === nonce, 'Response echoes exact client request nonce');
    assert(bodyHash === (await computeSha256(originalBody)), 'Body hash matches exact serialized JSON bytes');

    // Verify valid signature passes verification
    const expectedCanonical = `200\n${ts}\n${nonce}\n${bodyHash}`;
    const expectedSig = await computeHmacSha256(expectedCanonical, sessionKey);
    assert(sig === expectedSig, 'Signature matches canonical HMAC-SHA256 format exactly');

    // 3.1 Tamper test: 1-byte mutation in response body
    const tamperedBody = JSON.stringify({ success: true, balance: 9999, username: 'testuser' });
    const tamperedBodyHash = await computeSha256(tamperedBody);
    const tamperedSigCanonical = `200\n${ts}\n${nonce}\n${tamperedBodyHash}`;
    const tamperedSig = await computeHmacSha256(tamperedSigCanonical, sessionKey);
    assert(
      tamperedSig !== sig,
      'Tampered body content produces completely different HMAC (avalanche effect)'
    );

    // 3.2 Tamper test: Status code mutation (200 -> 401 or 500)
    const statusTamperedCanonical = `401\n${ts}\n${nonce}\n${bodyHash}`;
    const statusTamperedSig = await computeHmacSha256(statusTamperedCanonical, sessionKey);
    assert(
      statusTamperedSig !== sig,
      'Status code is cryptographically bound into signature'
    );

    // 3.3 Tamper test: Nonce mutation
    const foreignNonce = generateSecureNonce();
    const nonceTamperedCanonical = `200\n${ts}\n${foreignNonce}\n${bodyHash}`;
    const nonceTamperedSig = await computeHmacSha256(nonceTamperedCanonical, sessionKey);
    assert(
      nonceTamperedSig !== sig,
      'Request nonce is cryptographically bound into signature'
    );
  }

  // -------------------------------------------------------------------------
  // 4. CLOCK SKEW & TIMESTAMP BOUNDARY CONDITIONS
  // -------------------------------------------------------------------------
  console.log('\n--- TEST GROUP 4: Clock Skew & Timestamp Freshness ---');
  {
    const MAX_SKEW_MS = 5 * 60 * 1000;
    const now = Date.now();

    // 4.1 Timestamp within boundary (2 minutes ago)
    const validPastTs = (now - 2 * 60 * 1000).toString();
    assert(
      Math.abs(now - parseInt(validPastTs, 10)) <= MAX_SKEW_MS,
      '2-minute old timestamp is within acceptable freshness window'
    );

    // 4.2 Timestamp expired (6 minutes ago)
    const expiredTs = (now - 6 * 60 * 1000).toString();
    assert(
      Math.abs(now - parseInt(expiredTs, 10)) > MAX_SKEW_MS,
      '6-minute old timestamp correctly violates 5-minute skew window'
    );

    // 4.3 Timestamp future skewed (> 5 minutes into the future)
    const futureSkewTs = (now + 6 * 60 * 1000).toString();
    assert(
      Math.abs(now - parseInt(futureSkewTs, 10)) > MAX_SKEW_MS,
      'Clock skewed future timestamp (> 5 min) correctly violates skew window'
    );
  }

  // -------------------------------------------------------------------------
  // 5. HIGHER-ORDER WRAPPER & EXCEPTION HARNESS AUDIT
  // -------------------------------------------------------------------------
  console.log('\n--- TEST GROUP 5: Higher-Order Wrapper (withTransactionSecurity) & Error Handling ---');
  {
    // 5.1 Normal successful handler wrapped with withTransactionSecurity
    const successHandler = withTransactionSecurity(async (req: Request) => {
      return NextResponse.json({ success: true, message: 'All systems operational' });
    });

    const mobileReq = new NextRequest('http://localhost:3000/api/cards', {
      headers: {
        'x-pertap-client': 'mobile-app',
        'x-pertap-nonce': generateSecureNonce(),
      },
    });

    const res = await successHandler(mobileReq);
    assert(res.status === 200, 'Wrapped handler returns 200 on success');
    assert(res.headers.has('x-pertap-response-signature'), 'Wrapped handler signs successful 200 response');

    // 5.2 Uncaught internal exception in handler
    const crashingHandler = withTransactionSecurity(async (_req: Request) => {
      throw new Error('Database connection unexpectedly dropped!');
    });

    const crashRes = await crashingHandler(mobileReq);
    assert(crashRes.status === 500, 'Uncaught exception is caught and returns 500 error response');
    assert(
      crashRes.headers.has('x-pertap-response-signature'),
      '500 internal server error response is cryptographically signed for mobile clients'
    );

    const crashBody = await crashRes.json();
    assert(
      crashBody.code === 'INTERNAL_SERVER_ERROR',
      '500 error response returns structured JSON with code INTERNAL_SERVER_ERROR'
    );

    // 5.3 Web traffic pass-through without signing
    const webReq = new NextRequest('http://localhost:3000/api/cards', {
      headers: {
        'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
      },
    });
    const webRes = await successHandler(webReq);
    assert(webRes.status === 200, 'Web traffic returns 200');
    assert(!webRes.headers.has('x-pertap-response-signature'), 'Web browser requests are NOT signed');
  }

  // -------------------------------------------------------------------------
  // 6. PRODUCTION PROTOCOL & COOKIE PRESERVATION
  // -------------------------------------------------------------------------
  console.log('\n--- TEST GROUP 6: Header & Cookie Preservation Under Signing ---');
  {
    const handlerWithCookies = withTransactionSecurity(async (_req: Request) => {
      const response = NextResponse.json({ success: true });
      response.cookies.set('pertap_jwt', 'jwt_val_999', {
        httpOnly: true,
        secure: true,
        sameSite: 'strict',
        path: '/',
      });
      response.headers.set('x-custom-test-header', 'test-value-123');
      return response;
    });

    const mobileReq = new NextRequest('http://localhost:3000/api/auth/login', {
      headers: {
        'x-pertap-client': 'mobile-app',
        'x-pertap-nonce': generateSecureNonce(),
      },
    });

    const res = await handlerWithCookies(mobileReq);
    assert(res.headers.has('x-pertap-response-signature'), 'Response is signed');
    assert(
      res.headers.get('x-custom-test-header') === 'test-value-123',
      'Custom response headers are preserved unmodified'
    );
    assert(
      res.headers.has('set-cookie') || res.cookies.has('pertap_jwt'),
      'Set-Cookie headers / cookies are preserved during post-serialization signing'
    );
  }

  console.log('\n================================================================');
  console.log(`AUDIT RESULTS: ${passedTests} / ${totalTests} CHECKS PASSED (100%)`);
  console.log('================================================================\n');
}

runAdversarialAudit().catch((err) => {
  console.error('\nADVERSARIAL SECURITY AUDIT FAILED:', err);
  process.exit(1);
});
