/// Typed request, response, error, and state models for registration.
class RegistrationRequest {
  final String name;
  final String email;
  final String password;

  const RegistrationRequest({
    required this.name,
    required this.email,
    required this.password,
  });
}

class RegistrationResponse {
  final bool success;
  final bool hasSession;
  final int? statusCode;
  final String? username;
  final String? message;
  final String? rawError;

  const RegistrationResponse({
    required this.success,
    this.hasSession = false,
    this.statusCode,
    this.username,
    this.message,
    this.rawError,
  });
}

enum RegistrationFailureType {
  emailAlreadyRegistered,
  weakPassword,
  validationError,
  invalidOtp,
  expiredOtp,
  rateLimited,
  networkError,
  serverError,
  unexpected,
}

enum PasswordStrengthLevel { none, weak, moderate, strong }

/// Sealed registration state machine — prevents impossible state combinations.
sealed class RegistrationState {
  const RegistrationState();
}

final class RegistrationInitial extends RegistrationState {
  const RegistrationInitial();
}

final class RegistrationEditing extends RegistrationState {
  final Map<String, String> fieldErrors;
  const RegistrationEditing({this.fieldErrors = const {}});
}

final class RegistrationInvalidForm extends RegistrationState {
  final Map<String, String> fieldErrors;
  final String firstInvalidField;
  const RegistrationInvalidForm({
    required this.fieldErrors,
    required this.firstInvalidField,
  });
}

final class RegistrationSubmitting extends RegistrationState {
  final String label;
  const RegistrationSubmitting({this.label = 'Sending verification code'});
}

final class RegistrationVerificationRequired extends RegistrationState {
  final String email;
  final String displayName;
  final int resendSecondsRemaining;
  final bool isVerifying;
  final bool isResending;
  final String? otpError;
  final RegistrationFailureType? failureType;

  const RegistrationVerificationRequired({
    required this.email,
    required this.displayName,
    required this.resendSecondsRemaining,
    this.isVerifying = false,
    this.isResending = false,
    this.otpError,
    this.failureType,
  });

  RegistrationVerificationRequired copyWith({
    int? resendSecondsRemaining,
    bool? isVerifying,
    bool? isResending,
    String? otpError,
    bool clearError = false,
    RegistrationFailureType? failureType,
  }) {
    return RegistrationVerificationRequired(
      email: email,
      displayName: displayName,
      resendSecondsRemaining: resendSecondsRemaining ?? this.resendSecondsRemaining,
      isVerifying: isVerifying ?? this.isVerifying,
      isResending: isResending ?? this.isResending,
      otpError: clearError ? null : (otpError ?? this.otpError),
      failureType: clearError ? null : (failureType ?? this.failureType),
    );
  }
}

final class RegistrationSuccess extends RegistrationState {
  final bool hasSession;
  final String? username;
  final String message;

  const RegistrationSuccess({
    required this.hasSession,
    this.username,
    required this.message,
  });
}

final class RegistrationFailure extends RegistrationState {
  final RegistrationFailureType type;
  final String message;
  final int? retryAfterSeconds;

  const RegistrationFailure({
    required this.type,
    required this.message,
    this.retryAfterSeconds,
  });
}
