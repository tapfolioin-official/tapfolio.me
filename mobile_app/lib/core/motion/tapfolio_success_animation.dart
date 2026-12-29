import 'package:flutter/material.dart';
import '../design_system/tf_tokens.dart';
import 'motion_tokens.dart';

/// Refined **Peak-End Rule** success checkmark.
///
/// Briefly scales `0.85 → 1.07 → 1.0` while drawing the checkmark stroke,
/// with optional platform-native haptic feedback. Zero confetti, zero bounce.
class TfSuccessCheck extends StatefulWidget {
  final double size;
  final Color color;
  final bool triggerHaptic;

  const TfSuccessCheck({
    super.key,
    this.size = 56,
    this.color = TfColors.primary,
    this.triggerHaptic = true,
  });

  @override
  State<TfSuccessCheck> createState() => _TfSuccessCheckState();
}

class _TfSuccessCheckState extends State<TfSuccessCheck>
    with SingleTickerProviderStateMixin {
  late final AnimationController _ctrl;
  late final Animation<double> _scale;
  late final Animation<double> _draw;

  @override
  void initState() {
    super.initState();
    _ctrl = AnimationController(
      vsync: this,
      duration: TfMotionDurations.success,
    );
    _scale = TweenSequence<double>([
      TweenSequenceItem(
        tween: Tween(begin: 0.85, end: 1.07).chain(CurveTween(curve: Curves.easeOutCubic)),
        weight: 60,
      ),
      TweenSequenceItem(
        tween: Tween(begin: 1.07, end: 1.0).chain(CurveTween(curve: Curves.easeInOutCubic)),
        weight: 40,
      ),
    ]).animate(_ctrl);
    _draw = CurvedAnimation(
      parent: _ctrl,
      curve: const Interval(0.25, 1.0, curve: Curves.easeOutCubic),
    );
    if (widget.triggerHaptic) TfHaptics.success();
    _ctrl.forward();
  }

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final reduced = TfMotionConfig.isReduced(context);
    if (reduced) {
      return Container(
        width: widget.size,
        height: widget.size,
        decoration: BoxDecoration(
          color: widget.color.withValues(alpha: 0.12),
          shape: BoxShape.circle,
        ),
        alignment: Alignment.center,
        child: Icon(Icons.check_rounded, color: widget.color, size: widget.size * 0.56),
      );
    }

    return AnimatedBuilder(
      animation: _ctrl,
      builder: (_, _) {
        return Transform.scale(
          scale: _scale.value,
          child: Container(
            width: widget.size,
            height: widget.size,
            decoration: BoxDecoration(
              color: widget.color.withValues(alpha: 0.12),
              shape: BoxShape.circle,
            ),
            child: CustomPaint(
              painter: _CheckPainter(progress: _draw.value, color: widget.color),
            ),
          ),
        );
      },
    );
  }
}

class _CheckPainter extends CustomPainter {
  final double progress;
  final Color color;

  const _CheckPainter({required this.progress, required this.color});

  @override
  void paint(Canvas canvas, Size size) {
    final p = Paint()
      ..color = color
      ..strokeWidth = (size.width * 0.08).clamp(2.5, 5.0)
      ..style = PaintingStyle.stroke
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;

    final path = Path()
      ..moveTo(size.width * 0.28, size.height * 0.52)
      ..lineTo(size.width * 0.44, size.height * 0.67)
      ..lineTo(size.width * 0.72, size.height * 0.35);

    final metrics = path.computeMetrics();
    for (final metric in metrics) {
      final extract = metric.extractPath(0, metric.length * progress);
      canvas.drawPath(extract, p);
    }
  }

  @override
  bool shouldRepaint(covariant _CheckPainter oldDelegate) =>
      oldDelegate.progress != progress || oldDelegate.color != color;
}

/// Subtle, **finite** expanding NFC/connection ripple ring around a child.
///
/// Plays once (or on [trigger] change) rather than looping endlessly so the UI
/// stays calm and focused. Automatically disabled under reduced motion.
class TfNfcRipple extends StatefulWidget {
  final Widget child;
  final Color color;
  final double maxRadius;
  final Object? trigger;

  const TfNfcRipple({
    super.key,
    required this.child,
    this.color = TfColors.primary,
    this.maxRadius = 72,
    this.trigger,
  });

  @override
  State<TfNfcRipple> createState() => _TfNfcRippleState();
}

class _TfNfcRippleState extends State<TfNfcRipple>
    with SingleTickerProviderStateMixin {
  late final AnimationController _ctrl;

  @override
  void initState() {
    super.initState();
    _ctrl = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 900),
    )..forward();
  }

  @override
  void didUpdateWidget(covariant TfNfcRipple oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.trigger != widget.trigger) {
      _ctrl.forward(from: 0);
    }
  }

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (TfMotionConfig.isReduced(context)) return widget.child;

    return Stack(
      alignment: Alignment.center,
      clipBehavior: Clip.none,
      children: [
        AnimatedBuilder(
          animation: _ctrl,
          builder: (_, _) {
            final t = Curves.easeOutCubic.transform(_ctrl.value);
            if (_ctrl.value == 0 || _ctrl.value >= 1) return const SizedBox.shrink();
            final size = widget.maxRadius * 2 * (0.65 + 0.35 * t);
            return IgnorePointer(
              child: Container(
                width: size,
                height: size,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  border: Border.all(
                    color: widget.color.withValues(alpha: (1 - t) * 0.45),
                    width: 2.0,
                  ),
                ),
              ),
            );
          },
        ),
        widget.child,
      ],
    );
  }
}
