import 'dart:async';
import 'package:flutter/foundation.dart';
import 'registration_error_mapper.dart';
import 'registration_models.dart';
import 'registration_repository.dart';
import 'registration_validators.dart';

/// State manager for the backend-verified Tapfolio registration workflow.
///
/// Enforces:
/// - Single in-flight lock (prevents duplicate requests on rapid taps/Enter).
/// - In-memory-only password storage (cleared on success and dispose; never
///   persisted to preferences, logged, or passed in route arguments).
/// - Real backend contract: `send-otp` -> `verify-otp` -> `register (201)`.
/// - Lifecycle-safe notifications (`_disposed` guard + timer cancellation).
class RegistrationController extends ChangeNotifier {
  static const int resendCooldownSeconds = 60;

  final RegistrationRepository _repository;

  RegistrationState _state = const RegistrationInitial();
  RegistrationState get state => _state;

  bool _hasAttemptedSubmit = false;
  bool get hasAttemptedSubmit => _hasAttemptedSubmit;

  bool _inFlight = false;
  bool _disposed = false;
  Timer? _resendTimer;

  // Ephemeral in-memory registration context (never logged or persisted).
  String _pendingName = '';
  String _pendingEmail = '';
  String _pendingPassword = '';

  RegistrationController({RegistrationRepository? repository})
      : _repository = repository ?? ApiRegistrationRepository();

  void _emit(RegistrationState next) {
    if (_disposed) return;
    _state = next;
    notifyListeners();
  }

  Map<String, String> _validateAccountFields({
    required String name,
    required String email,
    required String password,
    required String confirmPassword,
  }) {
    final errors = <String, String>{};
    final nameErr = RegistrationValidators.validateName(name);
    if (nameErr != null) errors['name'] = nameErr;

    final emailErr = RegistrationValidators.validateEmail(email);
    if (emailErr != null) errors['email'] = emailErr;

    final passErr = RegistrationValidators.validatePassword(password);
    if (passErr != null) errors['password'] = passErr;

    final confirmErr = RegistrationValidators.validateConfirmPassword(password, confirmPassword);
    if (confirmErr != null) errors['confirmPassword'] = confirmErr;

    return errors;
  }

  /// Updates live field error state smoothly when user edits after first submit
  /// or clears backend errors naturally.
  void onAccountFieldEdited({
    required String name,
    required String email,
    required String password,
    required String confirmPassword,
  }) {
    if (_state is RegistrationVerificationRequired ||
        _state is RegistrationSubmitting ||
        _state is RegistrationSuccess) {
      return;
    }

    if (_hasAttemptedSubmit) {
      final errors = _validateAccountFields(
        name: name,
        email: email,
        password: password,
        confirmPassword: confirmPassword,
      );
      _emit(RegistrationEditing(fieldErrors: errors));
    } else if (_state is RegistrationFailure) {
      _emit(const RegistrationEditing());
    }
  }

  /// Validates and starts email OTP verification (`POST /api/auth/send-otp`).
  Future<void> submitAccountDetails({
    required String name,
    required String email,
    required String password,
    required String confirmPassword,
  }) async {
    if (_inFlight || _state is RegistrationSuccess) return;

    _hasAttemptedSubmit = true;
    final errors = _validateAccountFields(
      name: name,
      email: email,
      password: password,
      confirmPassword: confirmPassword,
    );

    if (errors.isNotEmpty) {
      final order = ['name', 'email', 'password', 'confirmPassword'];
      final first = order.firstWhere(errors.containsKey, orElse: () => errors.keys.first);
      _emit(RegistrationInvalidForm(fieldErrors: errors, firstInvalidField: first));
      return;
    }

    final cleanName = name.trim();
    final cleanEmail = RegistrationValidators.normalizeEmail(email);

    _inFlight = true;
    _emit(const RegistrationSubmitting(label: 'Sending verification code'));

    try {
      final otpRes = await _repository.sendOtp(cleanEmail);
      if (_disposed) return;

      if (!otpRes.success) {
        final mapped = RegistrationErrorMapper.map(
          statusCode: otpRes.statusCode,
          rawError: otpRes.rawError,
        );
        _emit(mapped);
        return;
      }

      // Store ephemerally in memory only while completing OTP -> register.
      _pendingName = cleanName;
      _pendingEmail = cleanEmail;
      _pendingPassword = password;

      _emit(RegistrationVerificationRequired(
        email: cleanEmail,
        displayName: cleanName,
        resendSecondsRemaining: resendCooldownSeconds,
      ));
      _startResendCooldown(resendCooldownSeconds);
    } catch (e) {
      if (_disposed) return;
      _emit(RegistrationErrorMapper.map(exception: e));
    } finally {
      _inFlight = false;
    }
  }

  void clearOtpError() {
    final current = _state;
    if (current is RegistrationVerificationRequired && current.otpError != null) {
      _emit(current.copyWith(clearError: true));
    }
  }

  /// Verifies OTP (`POST /api/auth/verify-otp`) and immediately creates the
  /// account (`POST /api/auth/register`).
  Future<void> verifyAndRegister(String rawOtp) async {
    final current = _state;
    if (_inFlight || current is! RegistrationVerificationRequired) return;

    final cleanedOtp = rawOtp.replaceAll(RegExp(r'\s+'), '');
    final otpValidation = RegistrationValidators.validateOtp(cleanedOtp);
    if (otpValidation != null) {
      _emit(current.copyWith(
        otpError: otpValidation,
        failureType: RegistrationFailureType.invalidOtp,
      ));
      return;
    }

    _inFlight = true;
    _emit(current.copyWith(isVerifying: true, clearError: true));

    try {
      final verifyRes = await _repository.verifyOtp(_pendingEmail, cleanedOtp);
      if (_disposed) return;

      if (!verifyRes.success) {
        final mapped = RegistrationErrorMapper.map(
          statusCode: verifyRes.statusCode,
          rawError: verifyRes.rawError,
        );
        _emit(current.copyWith(
          isVerifying: false,
          otpError: mapped.message,
          failureType: mapped.type,
        ));
        return;
      }

      // Backend has marked email verified — now create the account.
      final regRes = await _repository.register(
        RegistrationRequest(
          name: _pendingName,
          email: _pendingEmail,
          password: _pendingPassword,
        ),
      );
      if (_disposed) return;

      if (!regRes.success) {
        final mapped = RegistrationErrorMapper.map(
          statusCode: regRes.statusCode,
          rawError: regRes.rawError,
        );
        if (mapped.type == RegistrationFailureType.emailAlreadyRegistered) {
          _clearPendingSecret();
          _stopResendCooldown();
          _emit(mapped);
        } else {
          _emit(current.copyWith(
            isVerifying: false,
            otpError: mapped.message,
            failureType: mapped.type,
          ));
        }
        return;
      }

      _stopResendCooldown();
      _clearPendingSecret();

      if (regRes.hasSession) {
        await _repository.initializeProfileAfterSignup();
        if (_disposed) return;
        _emit(RegistrationSuccess(
          hasSession: true,
          username: regRes.username,
          message: 'Account created! Welcome to Tapfolio.',
        ));
      } else {
        _emit(RegistrationSuccess(
          hasSession: false,
          username: regRes.username,
          message: 'Account created. You can now sign in.',
        ));
      }
    } catch (e) {
      if (_disposed) return;
      final mapped = RegistrationErrorMapper.map(exception: e);
      _emit(current.copyWith(
        isVerifying: false,
        otpError: mapped.message,
        failureType: mapped.type,
      ));
    } finally {
      _inFlight = false;
    }
  }

  /// Requests a fresh OTP (`POST /api/auth/resend-otp`) respecting the 60s rule.
  Future<void> resendOtp() async {
    final current = _state;
    if (_inFlight ||
        current is! RegistrationVerificationRequired ||
        current.resendSecondsRemaining > 0) {
      return;
    }

    _inFlight = true;
    _emit(current.copyWith(isResending: true, clearError: true));

    try {
      final res = await _repository.resendOtp(_pendingEmail);
      if (_disposed) return;

      if (!res.success) {
        final mapped = RegistrationErrorMapper.map(
          statusCode: res.statusCode,
          rawError: res.rawError,
        );
        final wait = mapped.retryAfterSeconds ?? 0;
        _emit(current.copyWith(
          isResending: false,
          resendSecondsRemaining: wait > 0 ? wait : current.resendSecondsRemaining,
          otpError: mapped.message,
          failureType: mapped.type,
        ));
        if (wait > 0) _startResendCooldown(wait);
        return;
      }

      _emit(current.copyWith(
        isResending: false,
        resendSecondsRemaining: resendCooldownSeconds,
        clearError: true,
      ));
      _startResendCooldown(resendCooldownSeconds);
    } catch (e) {
      if (_disposed) return;
      final mapped = RegistrationErrorMapper.map(exception: e);
      _emit(current.copyWith(
        isResending: false,
        otpError: mapped.message,
        failureType: mapped.type,
      ));
    } finally {
      _inFlight = false;
    }
  }

  /// Returns to Stage 1 cleanly so user can edit email or account details.
  void returnToAccountForm() {
    _stopResendCooldown();
    _clearPendingSecret();
    _emit(const RegistrationEditing());
  }

  void _startResendCooldown(int seconds) {
    _stopResendCooldown();
    int remaining = seconds;
    _resendTimer = Timer.periodic(const Duration(seconds: 1), (timer) {
      if (_disposed) {
        timer.cancel();
        return;
      }
      final current = _state;
      if (current is! RegistrationVerificationRequired) {
        timer.cancel();
        return;
      }
      remaining -= 1;
      if (remaining <= 0) {
        timer.cancel();
        _emit(current.copyWith(resendSecondsRemaining: 0));
      } else {
        _emit(current.copyWith(resendSecondsRemaining: remaining));
      }
    });
  }

  void _stopResendCooldown() {
    _resendTimer?.cancel();
    _resendTimer = null;
  }

  void _clearPendingSecret() {
    _pendingPassword = '';
  }

  @override
  void dispose() {
    _disposed = true;
    _stopResendCooldown();
    _clearPendingSecret();
    super.dispose();
  }
}
