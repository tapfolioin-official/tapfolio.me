import '../../../services/api_service.dart';
import 'registration_models.dart';

/// Abstraction over backend registration/OTP endpoints for testability.
abstract class RegistrationRepository {
  Future<RegistrationResponse> sendOtp(String email);
  Future<RegistrationResponse> resendOtp(String email);
  Future<RegistrationResponse> verifyOtp(String email, String otp);
  Future<RegistrationResponse> register(RegistrationRequest request);
  Future<void> initializeProfileAfterSignup();
}

/// Live repository backed by [ApiService] and Tapfolio's verified endpoints:
/// - `POST /api/auth/send-otp`
/// - `POST /api/auth/resend-otp`
/// - `POST /api/auth/verify-otp`
/// - `POST /api/auth/register` (returns 201 + JWT/transactionKey)
class ApiRegistrationRepository implements RegistrationRepository {
  final ApiService _apiService;

  ApiRegistrationRepository({ApiService? apiService})
      : _apiService = apiService ?? ApiService();

  RegistrationResponse _fromMap(Map<String, dynamic> res) {
    final userMap = res['user'] is Map ? res['user'] as Map : null;
    return RegistrationResponse(
      success: res['success'] == true,
      hasSession: res['hasSession'] == true,
      statusCode: res['statusCode'] is int ? res['statusCode'] as int : null,
      username: userMap?['username']?.toString(),
      message: res['message']?.toString(),
      rawError: res['error']?.toString(),
    );
  }

  @override
  Future<RegistrationResponse> sendOtp(String email) async {
    return _fromMap(await _apiService.sendOtp(email));
  }

  @override
  Future<RegistrationResponse> resendOtp(String email) async {
    return _fromMap(await _apiService.resendOtp(email));
  }

  @override
  Future<RegistrationResponse> verifyOtp(String email, String otp) async {
    return _fromMap(await _apiService.verifyOtp(email, otp));
  }

  @override
  Future<RegistrationResponse> register(RegistrationRequest request) async {
    return _fromMap(
      await _apiService.register(
        request.name,
        '',
        request.email,
        request.password,
      ),
    );
  }

  @override
  Future<void> initializeProfileAfterSignup() async {
    try {
      await _apiService.initProfile();
    } catch (_) {
      // Backend already runs ensureUserSetup synchronously on register;
      // this fallback stays best-effort and never blocks onboarding.
    }
  }
}
