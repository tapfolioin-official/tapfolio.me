import 'package:flutter/material.dart';
import '../design_system/tf_tokens.dart';
import 'motion_tokens.dart';

/// Lightweight GPU-friendly skeleton placeholder with gentle opacity pulse.
///
/// Automatically renders static when reduced motion is enabled.
class TfSkeletonBox extends StatefulWidget {
  final double? width;
  final double height;
  final BorderRadius? borderRadius;
  final BoxShape shape;

  const TfSkeletonBox({
    super.key,
    this.width,
    required this.height,
    this.borderRadius,
    this.shape = BoxShape.rectangle,
  });

  @override
  State<TfSkeletonBox> createState() => _TfSkeletonBoxState();
}

class _TfSkeletonBoxState extends State<TfSkeletonBox>
    with SingleTickerProviderStateMixin {
  AnimationController? _ctrl;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final reduced = TfMotionConfig.isReduced(context);
    if (reduced) {
      _ctrl?.stop();
    } else if (_ctrl == null) {
      _ctrl = AnimationController(
        vsync: this,
        duration: const Duration(milliseconds: 1100),
      )..repeat(reverse: true);
    } else if (!_ctrl!.isAnimating) {
      _ctrl!.repeat(reverse: true);
    }
  }

  @override
  void dispose() {
    _ctrl?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final baseColor = TfColors.surfaceTertiary(context);
    final box = Container(
      width: widget.width,
      height: widget.height,
      decoration: BoxDecoration(
        color: baseColor,
        shape: widget.shape,
        borderRadius: widget.shape == BoxShape.circle
            ? null
            : (widget.borderRadius ?? TfRadius.smAll),
      ),
    );

    if (TfMotionConfig.isReduced(context) || _ctrl == null) return box;

    return AnimatedBuilder(
      animation: _ctrl!,
      builder: (_, child) {
        final t = Curves.easeInOut.transform(_ctrl!.value);
        return Opacity(
          opacity: 0.55 + (0.45 * t),
          child: child,
        );
      },
      child: box,
    );
  }
}

/// Smooth numeric count-up transition for real metrics (no stale/fake jumps).
class TfAnimatedNumber extends StatelessWidget {
  final int value;
  final TextStyle style;
  final String prefix;
  final String suffix;
  final Duration duration;

  const TfAnimatedNumber({
    super.key,
    required this.value,
    required this.style,
    this.prefix = '',
    this.suffix = '',
    this.duration = const Duration(milliseconds: 420),
  });

  @override
  Widget build(BuildContext context) {
    if (TfMotionConfig.isReduced(context)) {
      return Text('$prefix$value$suffix', style: style);
    }
    return TweenAnimationBuilder<double>(
      tween: Tween<double>(begin: 0, end: value.toDouble()),
      duration: duration,
      curve: TfMotionCurves.emphasized,
      builder: (_, animatedValue, _) {
        return Text('$prefix${animatedValue.round()}$suffix', style: style);
      },
    );
  }
}
