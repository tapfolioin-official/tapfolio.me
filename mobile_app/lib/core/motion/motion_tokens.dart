import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// Centralized motion timing scale for Tapfolio.
///
/// Follows the 19-rules timing discipline:
/// - Frequent interactions feel instant (80–180ms)
/// - Component transitions stay crisp (180–260ms)
/// - Page/sheet transitions feel natural (260–380ms)
/// - Peak-end success moments linger briefly (320–420ms)
abstract final class TfMotionDurations {
  static const Duration instant = Duration(milliseconds: 100);
  static const Duration micro = Duration(milliseconds: 140);
  static const Duration standard = Duration(milliseconds: 220);
  static const Duration page = Duration(milliseconds: 300);
  static const Duration sheet = Duration(milliseconds: 320);
  static const Duration sharedElement = Duration(milliseconds: 380);
  static const Duration success = Duration(milliseconds: 380);
  static const Duration staggerStep = Duration(milliseconds: 45);
  static const Duration maxStaggerDelay = Duration(milliseconds: 320);
}

/// Shared easing curve system — never linear for spatial motion.
abstract final class TfMotionCurves {
  static const Curve standard = Curves.easeInOutCubic;
  static const Curve enter = Curves.easeOutCubic;
  static const Curve exit = Curves.easeInCubic;
  static const Curve emphasized = Curves.easeOutQuart;
  static const Curve settle = Cubic(0.22, 1.0, 0.36, 1.0);
  static const Curve peakSettle = Cubic(0.34, 1.25, 0.64, 1.0);
}

/// Physical motion & ergonomic metrics.
abstract final class TfMotionMetrics {
  /// Subtle squash & stretch targets preserving legibility.
  static const double pressScaleButton = 0.975;
  static const double pressScaleCard = 0.98;
  static const double pressScaleCompact = 0.94;
  static const double pressScaleFab = 0.92;

  /// Fitts's Law minimum touch target dimension.
  static const double minTouchTarget = 48.0;

  /// Subtle slide offsets (fraction of child size).
  static const Offset revealOffset = Offset(0, 0.045);
  static const Offset pageSlideOffset = Offset(0.08, 0);
}

/// Accessibility & reduced-motion utilities.
abstract final class TfMotionConfig {
  static bool isReduced(BuildContext context) {
    return MediaQuery.maybeDisableAnimationsOf(context) ?? false;
  }

  static Duration resolve(BuildContext context, Duration duration) {
    return isReduced(context) ? Duration.zero : duration;
  }

  static Duration staggerDelay(int index, {Duration step = TfMotionDurations.staggerStep}) {
    final ms = (index * step.inMilliseconds).clamp(0, TfMotionDurations.maxStaggerDelay.inMilliseconds);
    return Duration(milliseconds: ms);
  }
}

/// Intentional haptic feedback wrappers.
abstract final class TfHaptics {
  static void select() => HapticFeedback.selectionClick();
  static void light() => HapticFeedback.lightImpact();
  static void medium() => HapticFeedback.mediumImpact();
  static void success() => HapticFeedback.mediumImpact();
  static void warning() => HapticFeedback.heavyImpact();
}
