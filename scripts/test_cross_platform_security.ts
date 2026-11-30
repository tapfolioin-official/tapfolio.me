import {
  computeSha256,
  computeHmacSha256,
  generateResponseSignature,
  signServerResponse,
  secureJsonResponse,
  isMobileRequest,
  generateSecureNonce,
  deriveSessionKey,
} from '../src/lib/security';
import { NextRequest, NextResponse } from 'next/server';

async function runCrossPlatformSecurityTests() {
  console.log('--- TAPFOLIO CROSS-PLATFORM HMAC SECURITY TEST SUITE ---');
  let passed = 0;
  let total = 0;

  function assert(condition: boolean, testName: string) {
    total++;
    if (condition) {
      console.log(`  ✓ [PASS] ${testName}`);
      passed++;
    } else {
      console.error(`  ✗ [FAIL] ${testName}`);
      throw new Error(`Test failed: ${testName}`);
    }
  }

  const testKey = 'test_key_secret_2026_abcdef123456';
  const testNonce = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
  const testTimestamp = '1715000000000';
  const statusCode = 200;

  // 1. Cross-Platform SHA-256 Hash Vector
  console.log('\n[VECTOR 1] Payload SHA-256 Hashing');
  const emptyHash = await computeSha256('');
  assert(
    emptyHash === 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    'Empty string produces standard SHA-256 empty hash matching Flutter'
  );

  const payload = '{"success":true,"user":{"id":1,"name":"Nibras"}}';
  const payloadHash = await computeSha256(payload);
  assert(
    payloadHash === '718b58ae7c77bd0f6407800fa78d370ff79871cd5df5c252219ad458620df056',
    'JSON payload produces exact 64-char SHA-256 hash matching Flutter'
  );

  // 2. Canonical String & HMAC-SHA256 Signature Cross-Verification
  console.log('\n[VECTOR 2] Canonical String & HMAC-SHA256 Response Signature');
  const canonical = `${statusCode}\n${testTimestamp}\n${testNonce}\n${payloadHash}`;
  const signature = await computeHmacSha256(canonical, testKey);
  assert(signature.length === 64, 'HMAC-SHA256 signature is 64 hex characters');

  // Verify that generateResponseSignature produces identical canonical representation
  const generatedSig = await generateResponseSignature(statusCode, testNonce, testKey, payloadHash);
  // generateResponseSignature uses Date.now(), so let's verify with deterministic function
  const manualSig = await computeHmacSha256(`${statusCode}\n${generatedSig.timestamp}\n${testNonce}\n${payloadHash}`, testKey);
  assert(
    generatedSig.signature === manualSig,
    'generateResponseSignature matches manual canonical HMAC computation'
  );

  // 3. signServerResponse Behavior
  console.log('\n[VECTOR 3] Server Response Signing');
  const mobileRequest = new NextRequest('https://www.tapfolio.me/api/auth/login', {
    method: 'POST',
    headers: {
      'x-pertap-client': 'mobile-app',
      'x-pertap-nonce': testNonce,
      'x-pertap-timestamp': testTimestamp,
      'x-pertap-signature': 'dummy_client_sig',
      'x-pertap-body-hash': payloadHash,
    },
  });

  assert(isMobileRequest(mobileRequest), 'isMobileRequest correctly detects mobile client');

  const webRequest = new NextRequest('https://www.tapfolio.me/api/auth/login', {
    method: 'POST',
    headers: {
      'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
      'content-type': 'application/json',
    },
  });

  assert(!isMobileRequest(webRequest), 'isMobileRequest correctly rejects standard web browser');

  // Sign response for mobile client
  const originalJsonResponse = NextResponse.json(
    { success: true, user: { id: 1, name: 'Nibras' } },
    { status: 200 }
  );
  originalJsonResponse.cookies.set('pertap_jwt', 'jwt_token_sample', { path: '/' });

  const signedResponse = await signServerResponse(mobileRequest, originalJsonResponse, testKey);
  assert(
    signedResponse.headers.has('x-pertap-response-signature'),
    'Signed response contains X-Pertap-Response-Signature header'
  );
  assert(
    signedResponse.headers.has('x-pertap-response-timestamp'),
    'Signed response contains X-Pertap-Response-Timestamp header'
  );
  assert(
    signedResponse.headers.has('x-pertap-response-nonce'),
    'Signed response contains X-Pertap-Response-Nonce header'
  );
  assert(
    signedResponse.headers.get('x-pertap-nonce') === testNonce,
    'Signed response echoes original request nonce'
  );
  assert(
    signedResponse.headers.has('x-pertap-body-hash'),
    'Signed response contains X-Pertap-Body-Hash header'
  );

  // Verify Set-Cookie preservation
  assert(
    signedResponse.headers.get('set-cookie')?.includes('pertap_jwt=jwt_token_sample'),
    'signServerResponse preserves cookies and Set-Cookie headers'
  );

  // Verify that body hash matches actual body
  const signedBody = await signedResponse.text();
  const calculatedBodyHash = await computeSha256(signedBody);
  assert(
    signedResponse.headers.get('x-pertap-body-hash') === calculatedBodyHash,
    'X-Pertap-Body-Hash strictly matches SHA-256 of final response body bytes'
  );

  // Verify signature validity against canonical string
  const respSig = signedResponse.headers.get('x-pertap-response-signature')!;
  const respTime = signedResponse.headers.get('x-pertap-response-timestamp')!;
  const expectedCanonical = `200\n${respTime}\n${testNonce}\n${calculatedBodyHash}`;
  const expectedSig = await computeHmacSha256(expectedCanonical, testKey);
  assert(
    respSig.toLowerCase() === expectedSig.toLowerCase(),
    'Cryptographic response signature perfectly validates against canonical string'
  );

  // 4. Web Request Passthrough (Untouched)
  console.log('\n[VECTOR 4] Web Request Passthrough Integrity');
  const webResponse = NextResponse.json({ success: true });
  const unsignedWebResponse = await signServerResponse(webRequest, webResponse, testKey);
  assert(
    !unsignedWebResponse.headers.has('x-pertap-response-signature'),
    'Web browser responses do not receive mobile signature headers'
  );

  // 5. Secure JSON Response Helper
  console.log('\n[VECTOR 5] secureJsonResponse Helper');
  const secureRes = await secureJsonResponse(
    mobileRequest,
    { error: 'Invalid email or password.' },
    { status: 401 },
    testKey
  );

  assert(secureRes.status === 401, 'secureJsonResponse preserves 401 status code');
  assert(
    secureRes.headers.has('x-pertap-response-signature'),
    'Error response (401) is cryptographically signed for mobile clients'
  );
  const secureResBody = await secureRes.text();
  const secureResBodyHash = await computeSha256(secureResBody);
  const secureResTime = secureRes.headers.get('x-pertap-response-timestamp')!;
  const expectedErrCanonical = `401\n${secureResTime}\n${testNonce}\n${secureResBodyHash}`;
  const expectedErrSig = await computeHmacSha256(expectedErrCanonical, testKey);
  assert(
    secureRes.headers.get('x-pertap-response-signature')?.toLowerCase() === expectedErrSig.toLowerCase(),
    '401 Error response signature matches HMAC-SHA256 of error payload'
  );

  console.log(`\n========================================`);
  console.log(`ALL ${passed}/${total} SECURITY VECTORS PASSED 100%!`);
  console.log(`========================================\n`);
}

runCrossPlatformSecurityTests().catch((err) => {
  console.error('Test suite failed:', err);
  process.exit(1);
});
