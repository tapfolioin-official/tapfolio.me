import 'dart:convert';
import 'dart:math';
import 'package:crypto/crypto.dart';
import 'package:http/http.dart' as http;
import '../utils/logger.dart';

class SecurityException implements Exception {
  final String message;
  const SecurityException(this.message);

  @override
  String toString() => 'SecurityException: $message';
}

/// Explicit documented policy for endpoint response signature requirements.
class EndpointSecurityPolicy {
  /// Set of API paths where response signing is explicitly not required
  /// (e.g., public health checks, ephemeral bootstrap handshake, or static version checks).
  static const Set<String> _unsignedEndpoints = {
    '/api/version',
    '/api/auth/handshake',
  };

  /// Determines whether the endpoint mandates a cryptographic HMAC response signature.
  static bool requiresResponseSignature(String? endpointPath) {
    if (endpointPath == null || endpointPath.trim().isEmpty) {
      return true; // Default to strict: require signature if path is unknown
    }
    final uri = Uri.tryParse(endpointPath.startsWith('http') ? endpointPath : 'https://tapfolio.me$endpointPath');
    final cleanPath = (uri?.path ?? endpointPath).toLowerCase().replaceAll(RegExp(r'/+$'), '');
    return !_unsignedEndpoints.contains(cleanPath);
  }
}

/// Transaction security service providing:
/// 1. Dynamic Key Management (Zero permanent secrets embedded in application binary).
/// 2. Cryptographic HMAC-SHA256 request signing covering method, path, query, timestamp, nonce, payload hash.
/// 3. Anti-Replay protection via high-entropy nonces.
/// 4. Cryptographic server reply validation.
class TransactionSecurityService {
  // Optional build-time flag for staging/isolated testing
  static const String _envSecret = String.fromEnvironment('API_TRANSACTION_SECRET');

  // Dynamically provisioned session key (bound to the active authenticated JWT session)
  static String? _sessionKey;

  // Ephemeral handshake credentials for unauthenticated requests
  static String? _handshakeToken;
  static String? _handshakeKey;

  static final Random _secureRandom = Random.secure();

  // Maximum allowed clock skew for response timestamp validation (5 minutes)
  static const int maxClockSkewMs = 5 * 60 * 1000;

  // Cache of consumed server response signatures for replay attack protection
  static final Map<String, int> _consumedResponseSignatures = {};

  static void _purgeExpiredResponseSignatures() {
    final now = DateTime.now().millisecondsSinceEpoch;
    _consumedResponseSignatures.removeWhere((sig, expiry) => now > expiry);
  }

  /// Resets the response replay cache (primarily for automated security tests).
  static void resetReplayCache() {
    _consumedResponseSignatures.clear();
  }

  /// Constant-time string equality check to mitigate side-channel timing attacks.
  static bool _constantTimeEquals(String a, String b) {
    if (a.length != b.length) return false;
    int result = 0;
    for (int i = 0; i < a.length; i++) {
      result |= a.codeUnitAt(i) ^ b.codeUnitAt(i);
    }
    return result == 0;
  }

  /// Sets the provisioned session transaction key upon authentication/login.
  static void setSessionKey(String key) {
    if (key.trim().isNotEmpty) {
      _sessionKey = key.trim();
      AppLogger.debug('[SECURITY] Session transaction key provisioned.');
    }
  }

  /// Sets ephemeral handshake credentials for pre-auth flows.
  static void setHandshakeCredentials({required String token, required String key}) {
    if (token.isNotEmpty && key.isNotEmpty) {
      _handshakeToken = token;
      _handshakeKey = key;
      AppLogger.debug('[SECURITY] Ephemeral handshake key provisioned.');
    }
  }

  /// Revokes and purges all active session keys from memory upon logout.
  static void clearSessionKeys() {
    _sessionKey = null;
    _handshakeToken = null;
    _handshakeKey = null;
    AppLogger.debug('[SECURITY] All transaction keys revoked and purged.');
  }

  /// Whether an active transaction key is currently provisioned.
  static bool get hasActiveKey =>
      (_sessionKey != null && _sessionKey!.isNotEmpty) ||
      (_handshakeKey != null && _handshakeKey!.isNotEmpty) ||
      _envSecret.isNotEmpty;

  /// Whether ephemeral handshake credentials are currently provisioned.
  static bool get hasHandshakeKey =>
      (_handshakeToken != null && _handshakeToken!.isNotEmpty) &&
      (_handshakeKey != null && _handshakeKey!.isNotEmpty);

  /// Resolves the current active signing key securely without exposing secrets.
  static String _resolveSigningKey({bool preferHandshake = false}) {
    if (preferHandshake) {
      if (_handshakeKey != null && _handshakeKey!.isNotEmpty) {
        return _handshakeKey!;
      }
      if (_envSecret.isNotEmpty) {
        return _envSecret;
      }
      throw const SecurityException(
        'No ephemeral handshake signing key provisioned for unauthenticated request.',
      );
    }
    if (_sessionKey != null && _sessionKey!.isNotEmpty) {
      return _sessionKey!;
    }
    if (_handshakeKey != null && _handshakeKey!.isNotEmpty) {
      return _handshakeKey!;
    }
    if (_envSecret.isNotEmpty) {
      return _envSecret;
    }
    throw const SecurityException(
      'No active transaction signing key provisioned. '
      'An ephemeral handshake credential or active session key is required.',
    );
  }

  /// Generates a cryptographically random 32-character hexadecimal nonce.
  static String generateNonce() {
    final values = List<int>.generate(16, (i) => _secureRandom.nextInt(256));
    return values.map((b) => b.toRadixString(16).padLeft(2, '0')).join();
  }

  /// Computes SHA-256 hash of the request payload.
  static String computeBodyHash(Object? body) {
    if (body == null) {
      return 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
    }

    List<int> bytes;
    if (body is String) {
      bytes = utf8.encode(body);
    } else if (body is List<int>) {
      bytes = body;
    } else if (body is Map<String, String>) {
      final formEncoded = body.entries
          .map((e) =>
              '${Uri.encodeQueryComponent(e.key)}=${Uri.encodeQueryComponent(e.value)}')
          .join('&');
      bytes = utf8.encode(formEncoded);
    } else {
      bytes = utf8.encode(body.toString());
    }

    if (bytes.isEmpty) {
      return 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
    }

    return sha256.convert(bytes).toString();
  }

  /// Generates cryptographic HMAC-SHA256 headers for an outgoing API request.
  /// Canonical String format: METHOD\nPATH\nQUERY\nTIMESTAMP\nNONCE\nBODY_HASH
  static Map<String, String> signRequest({
    required String method,
    required String path,
    required Object? body,
    String? explicitNonce,
    String? explicitKey,
    bool preferHandshake = false,
  }) {
    final timestamp = DateTime.now().millisecondsSinceEpoch.toString();
    final nonce = explicitNonce ?? generateNonce();
    final bodyHash = computeBodyHash(body);

    // Canonicalization: Parse path and query consistently
    final uri = Uri.parse(path.startsWith('http') ? path : 'https://api.tapfolio.me$path');
    final canonicalPath = uri.path;
    final canonicalQuery = uri.hasQuery ? uri.query : '';

    final canonicalString =
        '${method.toUpperCase()}\n$canonicalPath\n$canonicalQuery\n$timestamp\n$nonce\n$bodyHash';

    final secretToUse = explicitKey ?? _resolveSigningKey(preferHandshake: preferHandshake);
    final hmac = Hmac(sha256, utf8.encode(secretToUse));
    final signature = hmac.convert(utf8.encode(canonicalString)).toString();

    final headers = <String, String>{
      'X-Pertap-Client': 'mobile-app',
      'X-Pertap-Timestamp': timestamp,
      'X-Pertap-Nonce': nonce,
      'X-Pertap-Body-Hash': bodyHash,
      'X-Pertap-Signature': signature,
    };

    if ((preferHandshake || _sessionKey == null) && _handshakeToken != null) {
      headers['X-Pertap-Handshake'] = _handshakeToken!;
    }

    return headers;
  }

  /// Computes the expected response HMAC-SHA256 signature for verification.
  /// Canonical String format: STATUS\nTIMESTAMP\nNONCE\nBODY_HASH
  static String computeResponseSignature({
    required int statusCode,
    required String timestamp,
    required String nonce,
    String bodyHash = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    String? explicitKey,
    bool preferHandshake = false,
  }) {
    final canonical = '$statusCode\n$timestamp\n$nonce\n$bodyHash';
    final keyToUse = explicitKey ?? _resolveSigningKey(preferHandshake: preferHandshake);
    final hmac = Hmac(sha256, utf8.encode(keyToUse));
    return hmac.convert(utf8.encode(canonical)).toString();
  }

  /// Verifies the cryptographic HMAC-SHA256 signature of the server reply.
  /// Throws [SecurityException] if integrity check fails.
  static void verifyResponseIntegrity({
    required http.Response response,
    required String requestNonce,
    String? endpointPath,
    String? explicitKey,
    bool preferHandshake = false,
  }) {
    final requiresSignature = EndpointSecurityPolicy.requiresResponseSignature(endpointPath);

    final serverSignature =
        response.headers['x-pertap-response-signature'] ??
        response.headers['X-Pertap-Response-Signature'];

    // 1. Missing or empty signature handling
    if (serverSignature == null || serverSignature.trim().isEmpty) {
      if (requiresSignature) {
        AppLogger.error(
          '[SECURITY] Missing required cryptographic response signature for endpoint: ${endpointPath ?? "unknown"}',
        );
        throw SecurityException(
          'Missing required cryptographic response signature from server for endpoint: ${endpointPath ?? "unknown"}',
        );
      }
      AppLogger.debug(
        '[SECURITY] Response for explicitly unsigned endpoint ($endpointPath) received without signature.',
      );
      return;
    }

    final cleanSignature = serverSignature.trim().toLowerCase();

    // 2. Validate timestamp existence and freshness (5-minute sliding window)
    final serverTimestamp =
        response.headers['x-pertap-response-timestamp'] ??
        response.headers['X-Pertap-Response-Timestamp'];

    if (serverTimestamp == null || serverTimestamp.trim().isEmpty) {
      throw const SecurityException(
        'Missing required cryptographic response timestamp header.',
      );
    }

    final parsedTimestamp = int.tryParse(serverTimestamp.trim());
    if (parsedTimestamp == null) {
      throw const SecurityException(
        'Invalid cryptographic response timestamp format.',
      );
    }

    final now = DateTime.now().millisecondsSinceEpoch;
    if ((now - parsedTimestamp).abs() > maxClockSkewMs) {
      throw const SecurityException(
        'Cryptographic response timestamp expired or device clock skewed (must be within 5 minutes).',
      );
    }

    // 3. Validate response nonce / echoed request nonce
    final serverEchoNonce =
        response.headers['x-pertap-nonce'] ??
        response.headers['X-Pertap-Nonce'];

    if (serverEchoNonce != null && serverEchoNonce.trim().isNotEmpty) {
      if (serverEchoNonce.trim().toLowerCase() != requestNonce.trim().toLowerCase()) {
        throw const SecurityException(
          'Cryptographic response nonce mismatch: response bound to different request.',
        );
      }
    }

    // 4. Response Replay Protection
    _purgeExpiredResponseSignatures();
    if (_consumedResponseSignatures.containsKey(cleanSignature)) {
      throw const SecurityException(
        'Replay attack detected: Server response signature has already been processed.',
      );
    }
    _consumedResponseSignatures[cleanSignature] = now + maxClockSkewMs;

    // 5. Strict SHA-256 hash of the exact response bytes (NO empty-body fallback if body is non-empty)
    final responseBodyHash = computeBodyHash(response.bodyBytes.isNotEmpty ? response.bodyBytes : response.body);

    // 6. Compute expected canonical HMAC-SHA256 signature
    final expectedSignature = computeResponseSignature(
      statusCode: response.statusCode,
      timestamp: serverTimestamp.trim(),
      nonce: requestNonce.trim(),
      bodyHash: responseBodyHash,
      explicitKey: explicitKey,
      preferHandshake: preferHandshake,
    );

    // 7. Constant-time signature verification
    if (!_constantTimeEquals(expectedSignature.toLowerCase(), cleanSignature)) {
      AppLogger.error(
        '[SECURITY] Cryptographic response signature mismatch! '
        'Status: ${response.statusCode}, expected: $expectedSignature, received: $cleanSignature',
      );
      throw const SecurityException(
        'Server response cryptographic signature verification failed. '
        'Transaction data may have been tampered with or intercepted.',
      );
    }

    AppLogger.debug(
      '[SECURITY] ✓ Response integrity verified with HMAC-SHA256 signature.',
    );
  }
}
