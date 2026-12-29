import 'package:flutter/material.dart';
import 'motion_tokens.dart';

/// Tactile pressable wrapper implementing:
/// - **Doherty Threshold**: immediate pressed response within 1 frame.
/// - **Squash & Stretch**: restrained scale (0.97–0.98 by default) + soft opacity.
/// - **Interruptibility**: uses implicit animations safely across rapid taps.
/// - **Fitts's Law**: optional minimum 48×48 logical pixel hit target.
/// - **Reduced Motion**: removes scale motion while retaining opacity feedback.
class TfPressable extends StatefulWidget {
  final Widget child;
  final VoidCallback? onTap;
  final VoidCallback? onLongPress;
  final double pressedScale;
  final double pressedOpacity;
  final bool enableHaptic;
  final bool selectionHaptic;
  final bool enforceMinTouchTarget;
  final String? semanticLabel;
  final BorderRadius? borderRadius;

  const TfPressable({
    super.key,
    required this.child,
    this.onTap,
    this.onLongPress,
    this.pressedScale = TfMotionMetrics.pressScaleButton,
    this.pressedOpacity = 0.92,
    this.enableHaptic = true,
    this.selectionHaptic = false,
    this.enforceMinTouchTarget = false,
    this.semanticLabel,
    this.borderRadius,
  });

  @override
  State<TfPressable> createState() => _TfPressableState();
}

class _TfPressableState extends State<TfPressable> {
  bool _pressed = false;

  void _setPressed(bool value) {
    if (_pressed == value) return;
    if (mounted) setState(() => _pressed = value);
  }

  @override
  Widget build(BuildContext context) {
    final enabled = widget.onTap != null || widget.onLongPress != null;
    final reduced = TfMotionConfig.isReduced(context);
    final duration = TfMotionConfig.resolve(context, TfMotionDurations.instant);

    Widget content = widget.child;
    if (widget.enforceMinTouchTarget) {
      content = ConstrainedBox(
        constraints: const BoxConstraints(
          minWidth: TfMotionMetrics.minTouchTarget,
          minHeight: TfMotionMetrics.minTouchTarget,
        ),
        child: Center(widthFactor: 1, heightFactor: 1, child: content),
      );
    }

    content = AnimatedOpacity(
      opacity: (_pressed && enabled) ? widget.pressedOpacity : 1.0,
      duration: duration,
      curve: TfMotionCurves.enter,
      child: reduced
          ? content
          : AnimatedScale(
              scale: (_pressed && enabled) ? widget.pressedScale : 1.0,
              duration: duration,
              curve: TfMotionCurves.enter,
              child: content,
            ),
    );

    if (enabled) {
      content = GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTapDown: (_) => _setPressed(true),
        onTapCancel: () => _setPressed(false),
        onTapUp: (_) => _setPressed(false),
        onTap: widget.onTap == null
            ? null
            : () {
                if (widget.enableHaptic) {
                  if (widget.selectionHaptic) {
                    TfHaptics.select();
                  } else {
                    TfHaptics.light();
                  }
                }
                widget.onTap!();
              },
        onLongPress: widget.onLongPress,
        child: content,
      );
    }

    if (widget.semanticLabel != null) {
      content = Semantics(
        label: widget.semanticLabel,
        button: enabled,
        child: content,
      );
    }

    return content;
  }
}
