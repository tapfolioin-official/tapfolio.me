import 'dart:async';
import 'package:flutter/material.dart';
import 'motion_tokens.dart';

/// One-shot sequential entrance reveal for sections and list rows.
///
/// Follows the **Staggering**, **Frequency of Use**, and **Reduced Motion** rules:
/// - Default stagger step: 45ms (capped at 320ms so long lists stay crisp).
/// - Runs once per mount; never replays distractingly on tab switches.
/// - Cancels any pending delay on dispose (interruptible / leak-free).
/// - Respects `MediaQuery.disableAnimationsOf(context)` with zero timers.
class TfStaggeredReveal extends StatefulWidget {
  final Widget child;
  final int index;
  final Duration duration;
  final Duration? stepDelay;
  final double offsetY;
  final bool enabled;

  const TfStaggeredReveal({
    super.key,
    required this.child,
    this.index = 0,
    this.duration = TfMotionDurations.standard,
    this.stepDelay,
    this.offsetY = 12,
    this.enabled = true,
  });

  @override
  State<TfStaggeredReveal> createState() => _TfStaggeredRevealState();
}

class _TfStaggeredRevealState extends State<TfStaggeredReveal> {
  bool _visible = false;
  bool _scheduled = false;
  Timer? _timer;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_scheduled || _visible) return;
    if (!widget.enabled || TfMotionConfig.isReduced(context)) {
      _visible = true;
      _scheduled = true;
      return;
    }
    _scheduled = true;
    final delay = TfMotionConfig.staggerDelay(
      widget.index,
      step: widget.stepDelay ?? TfMotionDurations.staggerStep,
    );
    if (delay == Duration.zero) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) setState(() => _visible = true);
      });
    } else {
      _timer = Timer(delay, () {
        if (mounted) setState(() => _visible = true);
      });
    }
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final reduced = TfMotionConfig.isReduced(context);
    if (reduced || !widget.enabled) return widget.child;

    return AnimatedOpacity(
      opacity: _visible ? 1.0 : 0.0,
      duration: widget.duration,
      curve: TfMotionCurves.enter,
      child: AnimatedSlide(
        offset: _visible ? Offset.zero : Offset(0, widget.offsetY / 240),
        duration: widget.duration,
        curve: TfMotionCurves.settle,
        child: widget.child,
      ),
    );
  }
}
