import 'package:flutter/material.dart';
import 'motion_tokens.dart';

/// Unified native-feeling page transition builder for Tapfolio.
///
/// Uses restrained horizontal slide + opacity fade with `TfMotionCurves.settle`,
/// and respects `MediaQuery.disableAnimationsOf(context)` cleanly.
class TfPageTransitionsBuilder extends PageTransitionsBuilder {
  const TfPageTransitionsBuilder();

  @override
  Widget buildTransitions<T>(
    PageRoute<T> route,
    BuildContext context,
    Animation<double> animation,
    Animation<double> secondaryAnimation,
    Widget child,
  ) {
    if (TfMotionConfig.isReduced(context)) return child;

    final curved = CurvedAnimation(
      parent: animation,
      curve: TfMotionCurves.settle,
      reverseCurve: TfMotionCurves.exit,
    );
    final secondaryCurved = CurvedAnimation(
      parent: secondaryAnimation,
      curve: TfMotionCurves.standard,
    );

    final incomingSlide = Tween<Offset>(
      begin: const Offset(0.10, 0),
      end: Offset.zero,
    ).animate(curved);

    final outgoingSlide = Tween<Offset>(
      begin: Offset.zero,
      end: const Offset(-0.04, 0),
    ).animate(secondaryCurved);

    return SlideTransition(
      position: outgoingSlide,
      child: FadeTransition(
        opacity: Tween<double>(begin: 0.0, end: 1.0).animate(
          CurvedAnimation(
            parent: animation,
            curve: const Interval(0.0, 0.72, curve: Curves.easeOut),
          ),
        ),
        child: SlideTransition(
          position: incomingSlide,
          child: child,
        ),
      ),
    );
  }
}

/// Custom route with configurable calm/standard motion.
class TfPageRoute<T> extends PageRouteBuilder<T> {
  final WidgetBuilder builder;
  final bool calm;

  TfPageRoute({
    required this.builder,
    this.calm = false,
    super.settings,
  }) : super(
          transitionDuration: calm ? TfMotionDurations.standard : TfMotionDurations.page,
          reverseTransitionDuration: TfMotionDurations.standard,
          pageBuilder: (context, _, _) => builder(context),
          transitionsBuilder: (context, animation, secondaryAnimation, child) {
            if (TfMotionConfig.isReduced(context)) return child;
            final curved = CurvedAnimation(
              parent: animation,
              curve: TfMotionCurves.settle,
              reverseCurve: TfMotionCurves.exit,
            );
            if (calm) {
              return FadeTransition(opacity: curved, child: child);
            }
            return FadeTransition(
              opacity: Tween<double>(begin: 0.0, end: 1.0).animate(
                CurvedAnimation(
                  parent: animation,
                  curve: const Interval(0.0, 0.75, curve: Curves.easeOut),
                ),
              ),
              child: SlideTransition(
                position: Tween<Offset>(
                  begin: const Offset(0.08, 0),
                  end: Offset.zero,
                ).animate(curved),
                child: child,
              ),
            );
          },
        );
}

/// Navigation helpers enforcing consistent Tapfolio route transitions.
abstract final class TfMotionNav {
  static Future<T?> push<T>(BuildContext context, Widget page) {
    return Navigator.of(context).push<T>(TfPageRoute<T>(builder: (_) => page));
  }

  /// Calm fade transition for sensitive flows (e.g. Delete Account).
  static Future<T?> pushCalm<T>(BuildContext context, Widget page) {
    return Navigator.of(context).push<T>(
      TfPageRoute<T>(builder: (_) => page, calm: true),
    );
  }
}
