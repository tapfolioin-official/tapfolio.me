import 'dart:async';
import 'dart:io';
import 'registration_models.dart';

/// Maps backend HTTP codes, messages, and exceptions into safe, neutral
/// user-facing [RegistrationFailure] states without leaking internal details.
abstract final class RegistrationErrorMapper {
  static RegistrationFailure map({
    int? statusCode,
    String? rawError,
    Object? exception,
  }) {
    final lower = (rawError ?? exception?.toString() ?? '').toLowerCase();

    if (exception is SocketException ||
        exception is TimeoutException ||
        lower.contains('socketexception') ||
        lower.contains('connection') ||
        lower.contains('timeout') ||
        lower.contains('unreachable') ||
        lower.contains('failed host lookup') ||
        lower.contains('offline')) {
      return const RegistrationFailure(
        type: RegistrationFailureType.networkError,
        message: "Couldn't connect. Check your internet and try again.",
      );
    }

    if (statusCode == 429 || lower.contains('too many') || lower.contains('wait ')) {
      final retryMatch = RegExp(r'(\d+)\s*second').firstMatch(lower);
      final retrySeconds = retryMatch != null ? int.tryParse(retryMatch.group(1)!) : null;
      return RegistrationFailure(
        type: RegistrationFailureType.rateLimited,
        message: retrySeconds != null
            ? 'Please wait $retrySeconds seconds before trying again.'
            : 'Too many attempts. Please wait a moment and try again.',
        retryAfterSeconds: retrySeconds,
      );
    }

    if (lower.contains('already exists') ||
        lower.contains('already registered') ||
        statusCode == 409) {
      // Neutral enumeration-safe message aligned with production security guidance.
      return const RegistrationFailure(
        type: RegistrationFailureType.emailAlreadyRegistered,
        message: 'This email may already be registered. Try signing in instead.',
      );
    }

    if (lower.contains('expired')) {
      return const RegistrationFailure(
        type: RegistrationFailureType.expiredOtp,
        message: 'Verification code expired. Please request a new one.',
      );
    }

    if (lower.contains('invalid verification code') || lower.contains('incorrect attempts')) {
      return const RegistrationFailure(
        type: RegistrationFailureType.invalidOtp,
        message: 'That code does not match. Please check and try again.',
      );
    }

    if (lower.contains('password')) {
      return const RegistrationFailure(
        type: RegistrationFailureType.weakPassword,
        message: 'Password must be at least 6 characters.',
      );
    }

    if (statusCode != null && statusCode >= 500) {
      return const RegistrationFailure(
        type: RegistrationFailureType.serverError,
        message: 'Something went wrong. Please try again.',
      );
    }

    if (statusCode == 400 && rawError != null && rawError.isNotEmpty && rawError.length < 110) {
      return RegistrationFailure(
        type: RegistrationFailureType.validationError,
        message: rawError,
      );
    }

    return const RegistrationFailure(
      type: RegistrationFailureType.unexpected,
      message: 'Something went wrong. Please try again.',
    );
  }
}
