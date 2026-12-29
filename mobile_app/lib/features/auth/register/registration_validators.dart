import 'registration_models.dart';

/// Centralized, Unicode-safe validators aligned with the Tapfolio backend.
///
/// Never alters or trims passwords; trims whitespace only for name and email.
abstract final class RegistrationValidators {
  static const int minNameLength = 2;
  static const int maxNameLength = 80;
  static const int minPasswordLength = 6;

  // Permissive RFC-practical pattern supporting international TLDs and plus aliases.
  static final RegExp _emailPattern = RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$');
  static final RegExp _otpPattern = RegExp(r'^\d{6}$');

  static String normalizeEmail(String raw) => raw.trim().toLowerCase();

  static String? validateName(String raw) {
    final trimmed = raw.trim();
    if (trimmed.isEmpty) return 'Please enter your full name.';
    if (trimmed.runes.length < minNameLength) {
      return 'Name must be at least $minNameLength characters.';
    }
    if (trimmed.runes.length > maxNameLength) {
      return 'Name must be $maxNameLength characters or fewer.';
    }
    return null;
  }

  static String? validateEmail(String raw) {
    final trimmed = raw.trim();
    if (trimmed.isEmpty) return 'Please enter your email address.';
    if (!_emailPattern.hasMatch(trimmed)) {
      return 'Please enter a valid email address.';
    }
    return null;
  }

  /// Does NOT trim or alter the password value.
  static String? validatePassword(String raw) {
    if (raw.isEmpty) return 'Please create a password.';
    if (raw.length < minPasswordLength) {
      return 'Password must be at least $minPasswordLength characters.';
    }
    return null;
  }

  static String? validateConfirmPassword(String password, String confirm) {
    if (confirm.isEmpty) return 'Please confirm your password.';
    if (password != confirm) return 'Passwords do not match.';
    return null;
  }

  static String? validateOtp(String raw) {
    final cleaned = raw.replaceAll(RegExp(r'\s+'), '');
    if (cleaned.isEmpty) return 'Please enter the 6-digit verification code.';
    if (!_otpPattern.hasMatch(cleaned)) {
      return 'Enter the complete 6-digit code.';
    }
    return null;
  }

  static PasswordStrengthLevel evaluatePasswordStrength(String raw) {
    if (raw.isEmpty) return PasswordStrengthLevel.none;
    if (raw.length < minPasswordLength) return PasswordStrengthLevel.weak;

    int score = 0;
    if (raw.length >= 8) score++;
    if (raw.length >= 12) score++;
    if (RegExp(r'[A-Z]').hasMatch(raw) && RegExp(r'[a-z]').hasMatch(raw)) score++;
    if (RegExp(r'[0-9]').hasMatch(raw)) score++;
    if (RegExp(r'[^A-Za-z0-9]').hasMatch(raw)) score++;

    if (score >= 4) return PasswordStrengthLevel.strong;
    if (score >= 2) return PasswordStrengthLevel.moderate;
    return PasswordStrengthLevel.weak;
  }
}
