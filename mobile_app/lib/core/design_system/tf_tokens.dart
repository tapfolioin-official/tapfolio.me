import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

/// Semantic color tokens for Tapfolio (light & dark).
///
/// Designed for restraint, precision, and high contrast — inspired by
/// commercial identity and productivity products without decorative clutter.
abstract final class TfColors {
  // Brand accent
  static const Color primary = Color(0xFF0052FF);
  static const Color primaryHover = Color(0xFF0043D1);
  static const Color primarySubtleLight = Color(0xFFEEF3FF);
  static const Color primarySubtleDark = Color(0xFF142240);

  // Light palette (clean pure white + icy-blue-tinted surfaces matching brand board)
  static const Color backgroundLight = Color(0xFFFFFFFF);
  static const Color surfaceSecondaryLight = Color(0xFFF4F7FC);
  static const Color surfaceTertiaryLight = Color(0xFFE9EFF8);
  static const Color borderLight = Color(0xFFE4E9F2);
  static const Color borderStrongLight = Color(0xFFD0D8E5);
  static const Color textPrimaryLight = Color(0xFF101318);
  static const Color textSecondaryLight = Color(0xFF646B76);
  static const Color textTertiaryLight = Color(0xFF8C939E);

  // Dark palette
  static const Color backgroundDark = Color(0xFF0C0E12);
  static const Color surfaceSecondaryDark = Color(0xFF14171E);
  static const Color surfaceTertiaryDark = Color(0xFF1D212B);
  static const Color borderDark = Color(0xFF232833);
  static const Color borderStrongDark = Color(0xFF323846);
  static const Color textPrimaryDark = Color(0xFFF4F5F7);
  static const Color textSecondaryDark = Color(0xFF9AA1AC);
  static const Color textTertiaryDark = Color(0xFF6E7684);

  // Semantic states (restrained & WCAG AA accessible)
  static const Color success = Color(0xFF0D7A54);
  static const Color successDot = Color(0xFF10B981);
  static const Color successSubtleLight = Color(0xFFECFDF5);
  static const Color successSubtleDark = Color(0xFF0E2920);

  static const Color warning = Color(0xFFB45309);
  static const Color warningSubtleLight = Color(0xFFFFFBEB);
  static const Color warningSubtleDark = Color(0xFF2D210E);

  static const Color error = Color(0xFFC81E1E);
  static const Color errorSubtleLight = Color(0xFFFEF2F2);
  static const Color errorSubtleDark = Color(0xFF2C1416);

  // Adaptive helpers
  static bool isLight(BuildContext context) =>
      Theme.of(context).brightness == Brightness.light;

  static Color background(BuildContext context) =>
      isLight(context) ? backgroundLight : backgroundDark;

  static Color surfaceSecondary(BuildContext context) =>
      isLight(context) ? surfaceSecondaryLight : surfaceSecondaryDark;

  static Color surfaceTertiary(BuildContext context) =>
      isLight(context) ? surfaceTertiaryLight : surfaceTertiaryDark;

  static Color border(BuildContext context) =>
      isLight(context) ? borderLight : borderDark;

  static Color borderStrong(BuildContext context) =>
      isLight(context) ? borderStrongLight : borderStrongDark;

  static Color textPrimary(BuildContext context) =>
      isLight(context) ? textPrimaryLight : textPrimaryDark;

  static Color textSecondary(BuildContext context) =>
      isLight(context) ? textSecondaryLight : textSecondaryDark;

  static Color textTertiary(BuildContext context) =>
      isLight(context) ? textTertiaryLight : textTertiaryDark;

  static Color primarySubtle(BuildContext context) =>
      isLight(context) ? primarySubtleLight : primarySubtleDark;

  static Color successSubtle(BuildContext context) =>
      isLight(context) ? successSubtleLight : successSubtleDark;

  static Color warningSubtle(BuildContext context) =>
      isLight(context) ? warningSubtleLight : warningSubtleDark;

  static Color errorSubtle(BuildContext context) =>
      isLight(context) ? errorSubtleLight : errorSubtleDark;
}

/// Consistent 4px-base spacing scale.
abstract final class TfSpacing {
  static const double xxs = 2;
  static const double xs = 4;
  static const double sm = 8;
  static const double md = 12;
  static const double lg = 16;
  static const double xl = 20;
  static const double xxl = 24;
  static const double xxxl = 32;
  static const double section = 28;

  static const EdgeInsets screenPadding = EdgeInsets.symmetric(horizontal: lg);
  static const EdgeInsets cardPadding = EdgeInsets.all(lg);
}

/// Restrained border radius tokens (no toy pill bubbles everywhere).
abstract final class TfRadius {
  static const double xs = 6;
  static const double sm = 8;
  static const double md = 10;
  static const double lg = 12;
  static const double xl = 16;
  static const double pill = 999;

  static BorderRadius get smAll => BorderRadius.circular(sm);
  static BorderRadius get mdAll => BorderRadius.circular(md);
  static BorderRadius get lgAll => BorderRadius.circular(lg);
  static BorderRadius get xlAll => BorderRadius.circular(xl);
  static BorderRadius get pillAll => BorderRadius.circular(pill);
}

/// Icon sizing tokens.
abstract final class TfIconSize {
  static const double xs = 14;
  static const double sm = 16;
  static const double md = 20;
  static const double lg = 22;
  static const double xl = 28;
}

/// Component dimensions and touch target minimums.
abstract final class TfSize {
  static const double touchTarget = 44;
  static const double buttonHeight = 46;
  static const double buttonHeightCompact = 38;
  static const double inputHeight = 46;
  static const double rowMinHeight = 52;
  static const double navBarHeight = 60;
}

/// Subtle, fast, purposeful motion tokens.
abstract final class TfMotion {
  static const Duration fast = Duration(milliseconds: 140);
  static const Duration normal = Duration(milliseconds: 200);
  static const Duration sheet = Duration(milliseconds: 240);
  static const Curve curve = Curves.easeOutCubic;

  static Duration adaptive(BuildContext context, Duration duration) {
    final reduced = MediaQuery.maybeDisableAnimationsOf(context) ?? false;
    return reduced ? Duration.zero : duration;
  }
}

/// Refined Inter-based typography scale.
abstract final class TfTypography {
  static TextStyle display(Color color) => GoogleFonts.inter(
        fontSize: 26,
        fontWeight: FontWeight.w600,
        letterSpacing: -0.6,
        height: 1.2,
        color: color,
      );

  static TextStyle titleLg(Color color) => GoogleFonts.inter(
        fontSize: 20,
        fontWeight: FontWeight.w600,
        letterSpacing: -0.4,
        height: 1.25,
        color: color,
      );

  static TextStyle titleMd(Color color) => GoogleFonts.inter(
        fontSize: 16,
        fontWeight: FontWeight.w600,
        letterSpacing: -0.25,
        height: 1.3,
        color: color,
      );

  static TextStyle titleSm(Color color) => GoogleFonts.inter(
        fontSize: 14.5,
        fontWeight: FontWeight.w600,
        letterSpacing: -0.15,
        height: 1.35,
        color: color,
      );

  static TextStyle body(Color color) => GoogleFonts.inter(
        fontSize: 14,
        fontWeight: FontWeight.w400,
        letterSpacing: -0.05,
        height: 1.45,
        color: color,
      );

  static TextStyle bodyMedium(Color color) => GoogleFonts.inter(
        fontSize: 14,
        fontWeight: FontWeight.w500,
        letterSpacing: -0.05,
        height: 1.4,
        color: color,
      );

  static TextStyle caption(Color color) => GoogleFonts.inter(
        fontSize: 12.5,
        fontWeight: FontWeight.w400,
        height: 1.35,
        color: color,
      );

  static TextStyle captionMedium(Color color) => GoogleFonts.inter(
        fontSize: 12.5,
        fontWeight: FontWeight.w500,
        height: 1.3,
        color: color,
      );

  static TextStyle micro(Color color) => GoogleFonts.inter(
        fontSize: 11,
        fontWeight: FontWeight.w500,
        height: 1.2,
        color: color,
      );

  static TextStyle label(Color color) => GoogleFonts.inter(
        fontSize: 13,
        fontWeight: FontWeight.w500,
        height: 1.3,
        color: color,
      );
}
