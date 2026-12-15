import { NextRequest, NextResponse } from 'next/server';
import {
  verifyTransactionSecurity,
  generateResponseSignature,
  deriveSessionKey,
  deriveHandshakeKey,
  resolveRequestSecret,
  signServerResponse,
  computeHmacSha256,
  computeSha256,
} from '../src/lib/security';
import {
  deriveSessionKey as deriveEdgeSessionKey,
  deriveHandshakeKey as deriveEdgeHandshakeKey,
  resolveRequestSecret as resolveEdgeRequestSecret,
  verifyTransactionSecurity as verifyEdgeTransactionSecurity,
  secureJsonResponse as edgeSecureJsonResponse,
} from '../src/lib/edge-security';
import crypto from 'crypto';

async function runComprehensiveSecurityAudit() {
  console.log(`===========================================================`);
  console.log(` TAPFOLIO TRANSACTION SECURITY SUITE: AUDIT & VERIFICATION`);
  console.log(`===========================================================\n`);

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string, failureDetail?: string) {
    if (condition) {
      console.log(`  [PASS] ${testName}`);
      passed++;
    } else {
      console.error(`  [FAIL] ${testName}: ${failureDetail || 'Assertion failed'}`);
      failed++;
    }
  }

  // Middleware and route handlers must derive the same keys for the same credentials.
  const contractToken = 'shared_contract_test_jwt';
  const contractHandshake = 'shared_contract_test_handshake';
  assert(
    (await deriveEdgeSessionKey(contractToken)) === (await deriveSessionKey(contractToken)),
    '0. Middleware and route session-key derivation match'
  );
  assert(
    (await deriveEdgeHandshakeKey(contractHandshake)) === (await deriveHandshakeKey(contractHandshake)),
    '0. Middleware and route handshake-key derivation match'
  );
  const resumedSessionRequest = new NextRequest('http://localhost:3000/api/profile', {
    method: 'GET',
    headers: {
      authorization: `Bearer ${contractToken}`,
      'x-pertap-handshake': contractHandshake,
    },
  });
  assert(
    (await resolveEdgeRequestSecret(resumedSessionRequest)) ===
      (await resolveRequestSecret(resumedSessionRequest)) &&
      (await resolveRequestSecret(resumedSessionRequest)) ===
        (await deriveHandshakeKey(contractHandshake)),
    '0. Middleware and route use the handshake key while mobile session key is unprovisioned'
  );

  // Both mobile auth endpoints pass the same Edge HMAC gate before route logic.
  const authHandshakeToken = 'hs_auth_contract_test';
  const authHandshakeKey = await deriveHandshakeKey(authHandshakeToken);
  const authCases = [
    {
      path: '/api/auth/login',
      body: JSON.stringify({ email: 'test@example.invalid', password: 'not-a-real-password' }),
    },
    {
      path: '/api/auth/google',
      body: JSON.stringify({ idToken: 'invalid-test-token' }),
    },
  ];

  for (const [index, authCase] of authCases.entries()) {
    const authTimestamp = Date.now().toString();
    const authNonce = `auth-contract-nonce-${index}`;
    const authBodyHash = await computeSha256(authCase.body);
    const authCanonical =
      `POST\n${authCase.path}\n\n${authTimestamp}\n${authNonce}\n${authBodyHash}`;
    const authSignature = await computeHmacSha256(authCanonical, authHandshakeKey);
    const authRequest = new NextRequest(`http://localhost:3000${authCase.path}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-pertap-client': 'mobile-app',
        'x-pertap-handshake': authHandshakeToken,
        'x-pertap-timestamp': authTimestamp,
        'x-pertap-nonce': authNonce,
        'x-pertap-body-hash': authBodyHash,
        'x-pertap-signature': authSignature,
      },
    });

    const edgeVerification = await verifyEdgeTransactionSecurity(authRequest);
    assert(
      edgeVerification.valid,
      `0. Edge middleware accepts the ${authCase.path} handshake signature`
    );

    const edgeErrorPayload = {
      error: 'Invalid transaction signature: HMAC-SHA256 signature mismatch.',
      code: 'SECURITY_INTEGRITY_VIOLATION',
    };
    const edgeErrorResponse = await edgeSecureJsonResponse(
      authRequest,
      edgeErrorPayload,
      { status: 403 }
    );
    const edgeErrorBytes = new Uint8Array(await edgeErrorResponse.arrayBuffer());
    const edgeErrorTimestamp = edgeErrorResponse.headers.get('x-pertap-response-timestamp')!;
    const edgeErrorSignature = edgeErrorResponse.headers.get('x-pertap-response-signature')!;
    const edgeErrorBodyHash = await computeSha256(edgeErrorBytes);
    const expectedEdgeErrorSignature = await computeHmacSha256(
      `403\n${edgeErrorTimestamp}\n${authNonce}\n${edgeErrorBodyHash}`,
      authHandshakeKey
    );
    assert(
      new TextDecoder().decode(edgeErrorBytes) === JSON.stringify(edgeErrorPayload) &&
        edgeErrorBodyHash === 'ab7ed02b7a8e120e6823d4a4810c6e2470e5bbdef271f820ae1550930a73d018' &&
        edgeErrorSignature === expectedEdgeErrorSignature,
      `0. ${authCase.path} middleware error signature covers its exact response bytes`
    );

    const routeResponse = await signServerResponse(
      authRequest,
      NextResponse.json({ success: true, displayName: 'Tapfólio 🔐' })
    );
    const routeResponseBytes = new Uint8Array(await routeResponse.arrayBuffer());
    const routeResponseTimestamp = routeResponse.headers.get('x-pertap-response-timestamp')!;
    const routeResponseSignature = routeResponse.headers.get('x-pertap-response-signature')!;
    const routeResponseBodyHash = await computeSha256(routeResponseBytes);
    const expectedRouteResponseSignature = await computeHmacSha256(
      `${routeResponse.status}\n${routeResponseTimestamp}\n${authNonce}\n${routeResponseBodyHash}`,
      authHandshakeKey
    );
    assert(
      routeResponse.headers.get('x-pertap-body-hash') === routeResponseBodyHash &&
        routeResponseSignature === expectedRouteResponseSignature,
      `0. ${authCase.path} route response signature covers exact UTF-8 bytes`
    );
  }

  // 1. Web browser transparency (non-mobile requests pass without disruption)
  const webReq = new NextRequest('http://localhost:3000/api/profile', {
    method: 'GET',
    headers: { 'cookie': 'pertap_jwt=test_jwt_cookie' },
  });
  const webResult = await verifyTransactionSecurity(webReq);
  assert(webResult.valid && !webResult.isMobile, '1. Web browser request passes cleanly without HMAC check');

  // 2. Valid authenticated mobile request signing & verification
  const token = 'mock_user_jwt_token_for_session';
  const sessionKey = await deriveSessionKey(token);
  const method = 'POST';
  const path = '/api/cards';
  const query = 'filter=active';
  const timestamp = Date.now().toString();
  const nonce1 = crypto.randomBytes(16).toString('hex');
  const body = JSON.stringify({ title: 'Investor Card', theme: '0xFF0052FF' });
  const bodyHash = await computeSha256(body);

  // Canonical format: METHOD\nPATH\nQUERY\nTIMESTAMP\nNONCE\nBODY_HASH
  const canonical = `${method}\n${path}\n${query}\n${timestamp}\n${nonce1}\n${bodyHash}`;
  const signature = await computeHmacSha256(canonical, sessionKey);

  const validReq = new NextRequest(`http://localhost:3000${path}?${query}`, {
    method,
    headers: {
      'authorization': `Bearer ${token}`,
      'x-pertap-client': 'mobile-app',
      'x-pertap-timestamp': timestamp,
      'x-pertap-nonce': nonce1,
      'x-pertap-body-hash': bodyHash,
      'x-pertap-signature': signature,
    },
  });
  const validResult = await verifyTransactionSecurity(validReq);
  assert(validResult.valid && validResult.isMobile, '2. Valid authenticated mobile request verified with session-derived key');

  // 3. Modified request payload (tampering detection)
  const tamperedBodyHash = await computeSha256('{"hacked": true}');
  const tamperedReq = new NextRequest(`http://localhost:3000${path}?${query}`, {
    method,
    headers: {
      'authorization': `Bearer ${token}`,
      'x-pertap-client': 'mobile-app',
      'x-pertap-timestamp': timestamp,
      'x-pertap-nonce': crypto.randomBytes(16).toString('hex'),
      'x-pertap-body-hash': tamperedBodyHash,
      'x-pertap-signature': signature, // signature made with original body hash
    },
  });
  const tamperedResult = await verifyTransactionSecurity(tamperedReq);
  assert(!tamperedResult.valid && tamperedResult.status === 403, '3. Modified request payload detected and blocked with 403');

  // 4. Invalid signature detection
  const invalidSigReq = new NextRequest(`http://localhost:3000${path}?${query}`, {
    method,
    headers: {
      'authorization': `Bearer ${token}`,
      'x-pertap-client': 'mobile-app',
      'x-pertap-timestamp': timestamp,
      'x-pertap-nonce': crypto.randomBytes(16).toString('hex'),
      'x-pertap-body-hash': bodyHash,
      'x-pertap-signature': '0000000000000000000000000000000000000000000000000000000000000000',
    },
  });
  const invalidSigResult = await verifyTransactionSecurity(invalidSigReq);
  assert(!invalidSigResult.valid && invalidSigResult.status === 403, '4. Invalid signature rejected with 403 Forbidden');

  // 5. Anti-Replay Attack Protection (Replay of nonce1)
  const replayReq = new NextRequest(`http://localhost:3000${path}?${query}`, {
    method,
    headers: {
      'authorization': `Bearer ${token}`,
      'x-pertap-client': 'mobile-app',
      'x-pertap-timestamp': timestamp,
      'x-pertap-nonce': nonce1, // replayed nonce1
      'x-pertap-body-hash': bodyHash,
      'x-pertap-signature': signature,
    },
  });
  const replayResult = await verifyTransactionSecurity(replayReq);
  assert(!replayResult.valid && replayResult.status === 403, '5. Replay attack blocked with 403 Forbidden (Nonce already consumed)');

  // 6. Expired timestamp (> 5 minutes in the past)
  const expiredTime = (Date.now() - 6 * 60 * 1000).toString(); // 6 mins ago
  const expiredNonce = crypto.randomBytes(16).toString('hex');
  const expiredCanonical = `${method}\n${path}\n${query}\n${expiredTime}\n${expiredNonce}\n${bodyHash}`;
  const expiredSig = await computeHmacSha256(expiredCanonical, sessionKey);

  const expiredReq = new NextRequest(`http://localhost:3000${path}?${query}`, {
    method,
    headers: {
      'authorization': `Bearer ${token}`,
      'x-pertap-client': 'mobile-app',
      'x-pertap-timestamp': expiredTime,
      'x-pertap-nonce': expiredNonce,
      'x-pertap-body-hash': bodyHash,
      'x-pertap-signature': expiredSig,
    },
  });
  const expiredResult = await verifyTransactionSecurity(expiredReq);
  assert(!expiredResult.valid && expiredResult.status === 403, '6. Expired timestamp rejected (past 5-minute window)');

  // 7. Future timestamp (> 5 minutes in the future)
  const futureTime = (Date.now() + 10 * 60 * 1000).toString(); // 10 mins in future
  const futureNonce = crypto.randomBytes(16).toString('hex');
  const futureCanonical = `${method}\n${path}\n${query}\n${futureTime}\n${futureNonce}\n${bodyHash}`;
  const futureSig = await computeHmacSha256(futureCanonical, sessionKey);

  const futureReq = new NextRequest(`http://localhost:3000${path}?${query}`, {
    method,
    headers: {
      'authorization': `Bearer ${token}`,
      'x-pertap-client': 'mobile-app',
      'x-pertap-timestamp': futureTime,
      'x-pertap-nonce': futureNonce,
      'x-pertap-body-hash': bodyHash,
      'x-pertap-signature': futureSig,
    },
  });
  const futureResult = await verifyTransactionSecurity(futureReq);
  assert(!futureResult.valid && futureResult.status === 403, '7. Future-dated timestamp rejected (anti-clock tampering)');

  // 8. Server Response Signing & Body Binding
  const responseStatus = 200;
  const resBody = JSON.stringify({ success: true, cardId: 'card_123' });
  const resBodyHash = await computeSha256(resBody);
  const responseSignature = await generateResponseSignature(responseStatus, nonce1, sessionKey, resBodyHash);

  assert(Boolean(responseSignature.signature && responseSignature.timestamp), '8. Server response signed with status, timestamp, nonce, and bodyHash');

  // 9. Concurrent Duplicate Transactions (Race Condition Test)
  const concurrentNonce = crypto.randomBytes(16).toString('hex');
  const concurrentTime = Date.now().toString();
  const concurrentCanonical = `${method}\n${path}\n${query}\n${concurrentTime}\n${concurrentNonce}\n${bodyHash}`;
  const concurrentSig = await computeHmacSha256(concurrentCanonical, sessionKey);

  const createConcurrentReq = () =>
    new NextRequest(`http://localhost:3000${path}?${query}`, {
      method,
      headers: {
        'authorization': `Bearer ${token}`,
        'x-pertap-client': 'mobile-app',
        'x-pertap-timestamp': concurrentTime,
        'x-pertap-nonce': concurrentNonce,
        'x-pertap-body-hash': bodyHash,
        'x-pertap-signature': concurrentSig,
      },
    });

  const [resA, resB] = await Promise.all([
    verifyTransactionSecurity(createConcurrentReq()),
    verifyTransactionSecurity(createConcurrentReq()),
  ]);

  // Exactly one must succeed, and the other must be rejected as a replay
  const onePassedOneFailed = (resA.valid && !resB.valid && resB.status === 403) || (!resA.valid && resB.valid && resA.status === 403);
  assert(onePassedOneFailed, '9. Concurrent duplicate requests race condition handled: exactly one succeeds, duplicate rejected');

  // 10. Handshake Key Provisioning for Unauthenticated Flows
  const handshakeToken = 'hs_device_token_999';
  const handshakeKey = await deriveHandshakeKey(handshakeToken);
  const hsTime = Date.now().toString();
  const hsNonce = crypto.randomBytes(16).toString('hex');
  const loginBody = JSON.stringify({ email: 'user@tapfolio.me', password: 'secretpassword' });
  const loginBodyHash = await computeSha256(loginBody);
  const hsCanonical = `POST\n/api/auth/login\n\n${hsTime}\n${hsNonce}\n${loginBodyHash}`;
  const hsSignature = await computeHmacSha256(hsCanonical, handshakeKey);

  const handshakeReq = new NextRequest('http://localhost:3000/api/auth/login', {
    method: 'POST',
    headers: {
      'x-pertap-client': 'mobile-app',
      'x-pertap-handshake': handshakeToken,
      'x-pertap-timestamp': hsTime,
      'x-pertap-nonce': hsNonce,
      'x-pertap-body-hash': loginBodyHash,
      'x-pertap-signature': hsSignature,
    },
  });
  const handshakeResult = await verifyTransactionSecurity(handshakeReq);
  assert(handshakeResult.valid && handshakeResult.isMobile, '10. Pre-auth request verified using dynamic ephemeral handshake key (zero static secrets)');

  console.log(`\n===========================================================`);
  console.log(` AUDIT COMPLETE: ${passed} PASSED, ${failed} FAILED`);
  console.log(`===========================================================`);

  if (failed > 0) {
    process.exit(1);
  }
}

runComprehensiveSecurityAudit();
