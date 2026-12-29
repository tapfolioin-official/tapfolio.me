import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'tf_tokens.dart';

enum TfButtonVariant { primary, secondary, destructive, ghost }

/// Consistent, accessible Tapfolio button component.
class TfButton extends StatelessWidget {
  final String label;
  final VoidCallback? onPressed;
  final TfButtonVariant variant;
  final IconData? icon;
  final bool loading;
  final bool expand;
  final bool compact;

  const TfButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.variant = TfButtonVariant.primary,
    this.icon,
    this.loading = false,
    this.expand = false,
    this.compact = false,
  });

  const TfButton.primary({
    super.key,
    required this.label,
    required this.onPressed,
    this.icon,
    this.loading = false,
    this.expand = true,
    this.compact = false,
  }) : variant = TfButtonVariant.primary;

  const TfButton.secondary({
    super.key,
    required this.label,
    required this.onPressed,
    this.icon,
    this.loading = false,
    this.expand = false,
    this.compact = false,
  }) : variant = TfButtonVariant.secondary;

  const TfButton.destructive({
    super.key,
    required this.label,
    required this.onPressed,
    this.icon,
    this.loading = false,
    this.expand = false,
    this.compact = false,
  }) : variant = TfButtonVariant.destructive;

  @override
  Widget build(BuildContext context) {
    final isLight = TfColors.isLight(context);
    final height = compact ? TfSize.buttonHeightCompact : TfSize.buttonHeight;
    final disabled = onPressed == null || loading;

    Color bg;
    Color fg;
    BorderSide side = BorderSide.none;

    switch (variant) {
      case TfButtonVariant.primary:
        bg = disabled ? TfColors.primary.withValues(alpha: 0.45) : TfColors.primary;
        fg = Colors.white;
        break;
      case TfButtonVariant.secondary:
        bg = TfColors.background(context);
        fg = disabled ? TfColors.textTertiary(context) : TfColors.textPrimary(context);
        side = BorderSide(color: TfColors.border(context), width: 1);
        break;
      case TfButtonVariant.destructive:
        bg = isLight ? TfColors.errorSubtleLight : TfColors.errorSubtleDark;
        fg = TfColors.error;
        side = BorderSide(color: TfColors.error.withValues(alpha: 0.25), width: 1);
        break;
      case TfButtonVariant.ghost:
        bg = Colors.transparent;
        fg = disabled ? TfColors.textTertiary(context) : TfColors.primary;
        break;
    }

    final child = loading
        ? SizedBox(
            width: 16,
            height: 16,
            child: CircularProgressIndicator(strokeWidth: 2, color: fg),
          )
        : Row(
            mainAxisSize: MainAxisSize.min,
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              if (icon != null) ...[
                Icon(icon, size: TfIconSize.sm, color: fg),
                const SizedBox(width: 6),
              ],
              Flexible(
                child: Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TfTypography.bodyMedium(fg).copyWith(
                    fontWeight: FontWeight.w600,
                    fontSize: compact ? 13 : 14,
                  ),
                ),
              ),
            ],
          );

    final button = SizedBox(
      height: height,
      width: expand ? double.infinity : null,
      child: Material(
        color: bg,
        shape: RoundedRectangleBorder(
          borderRadius: TfRadius.mdAll,
          side: side,
        ),
        child: InkWell(
          onTap: disabled
              ? null
              : () {
                  HapticFeedback.lightImpact();
                  onPressed?.call();
                },
          borderRadius: TfRadius.mdAll,
          child: Padding(
            padding: EdgeInsets.symmetric(horizontal: compact ? 12 : 16),
            child: Center(widthFactor: expand ? null : 1, child: child),
          ),
        ),
      ),
    );

    return Semantics(button: true, enabled: !disabled, label: label, child: button);
  }
}

/// Clean flat surface container with hairline border (zero unnecessary shadows).
class TfSurface extends StatelessWidget {
  final Widget child;
  final EdgeInsetsGeometry? padding;
  final EdgeInsetsGeometry? margin;
  final Color? color;
  final double radius;
  final bool showBorder;

  const TfSurface({
    super.key,
    required this.child,
    this.padding,
    this.margin,
    this.color,
    this.radius = TfRadius.lg,
    this.showBorder = true,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: margin,
      padding: padding,
      decoration: BoxDecoration(
        color: color ?? TfColors.background(context),
        borderRadius: BorderRadius.circular(radius),
        border: showBorder
            ? Border.all(color: TfColors.border(context), width: 1)
            : null,
      ),
      child: child,
    );
  }
}

/// Section header with restrained typography and optional trailing action.
class TfSectionHeader extends StatelessWidget {
  final String title;
  final String? actionLabel;
  final VoidCallback? onActionTap;
  final EdgeInsetsGeometry padding;

  const TfSectionHeader({
    super.key,
    required this.title,
    this.actionLabel,
    this.onActionTap,
    this.padding = const EdgeInsets.only(bottom: TfSpacing.sm),
  });

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: padding,
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(
            title,
            style: TfTypography.titleSm(TfColors.textPrimary(context)),
          ),
          if (actionLabel != null && onActionTap != null)
            InkWell(
              onTap: onActionTap,
              borderRadius: TfRadius.smAll,
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 2),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      actionLabel!,
                      style: TfTypography.captionMedium(TfColors.primary),
                    ),
                    const SizedBox(width: 2),
                    const Icon(
                      Icons.chevron_right_rounded,
                      size: TfIconSize.sm,
                      color: TfColors.primary,
                    ),
                  ],
                ),
              ),
            ),
        ],
      ),
    );
  }
}

/// Precision grouped list container with hairline internal dividers.
class TfGroupedList extends StatelessWidget {
  final List<Widget> children;
  final EdgeInsetsGeometry? margin;

  const TfGroupedList({super.key, required this.children, this.margin});

  @override
  Widget build(BuildContext context) {
    final items = <Widget>[];
    for (int i = 0; i < children.length; i++) {
      items.add(children[i]);
      if (i < children.length - 1) {
        items.add(
          Divider(
            height: 1,
            thickness: 1,
            color: TfColors.border(context),
            indent: 52,
          ),
        );
      }
    }

    return TfSurface(
      margin: margin,
      child: ClipRRect(
        borderRadius: TfRadius.lgAll,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: items,
        ),
      ),
    );
  }
}

/// Standard grouped list row with optional leading icon, subtitle, and trailing widget.
class TfListRow extends StatelessWidget {
  final String title;
  final String? subtitle;
  final IconData? icon;
  final Color? iconColor;
  final Widget? trailing;
  final VoidCallback? onTap;
  final bool destructive;

  const TfListRow({
    super.key,
    required this.title,
    this.subtitle,
    this.icon,
    this.iconColor,
    this.trailing,
    this.onTap,
    this.destructive = false,
  });

  @override
  Widget build(BuildContext context) {
    final fg = destructive ? TfColors.error : TfColors.textPrimary(context);
    final leadingColor = destructive
        ? TfColors.error
        : (iconColor ?? TfColors.textSecondary(context));

    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap == null
            ? null
            : () {
                HapticFeedback.selectionClick();
                onTap?.call();
              },
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: TfSize.rowMinHeight),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
            child: Row(
              children: [
                if (icon != null) ...[
                  Container(
                    width: 28,
                    height: 28,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      color: TfColors.surfaceSecondary(context),
                      borderRadius: TfRadius.smAll,
                    ),
                    child: Icon(icon, size: TfIconSize.sm, color: leadingColor),
                  ),
                  const SizedBox(width: 12),
                ],
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        title,
                        style: TfTypography.bodyMedium(fg),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                      if (subtitle != null && subtitle!.isNotEmpty) ...[
                        const SizedBox(height: 2),
                        Text(
                          subtitle!,
                          style: TfTypography.caption(TfColors.textSecondary(context)),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ],
                    ],
                  ),
                ),
                if (trailing != null)
                  trailing!
                else if (onTap != null)
                  Icon(
                    Icons.chevron_right_rounded,
                    size: TfIconSize.md,
                    color: TfColors.textTertiary(context),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Restrained semantic status badge (e.g. Active, Verified, Offline).
enum TfStatusTone { neutral, success, warning, error, primary }

class TfStatusBadge extends StatelessWidget {
  final String label;
  final TfStatusTone tone;
  final bool showDot;

  const TfStatusBadge({
    super.key,
    required this.label,
    this.tone = TfStatusTone.neutral,
    this.showDot = true,
  });

  @override
  Widget build(BuildContext context) {
    final Color fg;
    final Color bg;
    final Color dot;

    switch (tone) {
      case TfStatusTone.success:
        fg = TfColors.success;
        bg = TfColors.successSubtle(context);
        dot = TfColors.successDot;
        break;
      case TfStatusTone.warning:
        fg = TfColors.warning;
        bg = TfColors.warningSubtle(context);
        dot = TfColors.warning;
        break;
      case TfStatusTone.error:
        fg = TfColors.error;
        bg = TfColors.errorSubtle(context);
        dot = TfColors.error;
        break;
      case TfStatusTone.primary:
        fg = TfColors.primary;
        bg = TfColors.primarySubtle(context);
        dot = TfColors.primary;
        break;
      case TfStatusTone.neutral:
        fg = TfColors.textSecondary(context);
        bg = TfColors.surfaceSecondary(context);
        dot = TfColors.textTertiary(context);
        break;
    }

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: TfRadius.pillAll,
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (showDot) ...[
            Container(
              width: 6,
              height: 6,
              decoration: BoxDecoration(color: dot, shape: BoxShape.circle),
            ),
            const SizedBox(width: 5),
          ],
          Text(
            label,
            style: TfTypography.micro(fg).copyWith(fontWeight: FontWeight.w600),
          ),
        ],
      ),
    );
  }
}

/// Clean circular avatar with subtle hairline border (no rainbow gradients).
class TfAvatar extends StatelessWidget {
  final ImageProvider? image;
  final String? fallbackInitial;
  final double size;
  final bool showOnlineDot;

  const TfAvatar({
    super.key,
    this.image,
    this.fallbackInitial,
    this.size = 48,
    this.showOnlineDot = false,
  });

  @override
  Widget build(BuildContext context) {
    final borderColor = TfColors.border(context);
    return Stack(
      clipBehavior: Clip.none,
      children: [
        Container(
          width: size,
          height: size,
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            color: TfColors.surfaceSecondary(context),
            border: Border.all(color: borderColor, width: 1),
          ),
          clipBehavior: Clip.antiAlias,
          alignment: Alignment.center,
          child: image != null
              ? Image(
                  image: image!,
                  width: size,
                  height: size,
                  fit: BoxFit.cover,
                  errorBuilder: (_, _, _) => _fallback(context),
                )
              : _fallback(context),
        ),
        if (showOnlineDot)
          Positioned(
            right: 0,
            bottom: 0,
            child: Container(
              width: size * 0.22,
              height: size * 0.22,
              decoration: BoxDecoration(
                color: TfColors.successDot,
                shape: BoxShape.circle,
                border: Border.all(color: TfColors.background(context), width: 2),
              ),
            ),
          ),
      ],
    );
  }

  Widget _fallback(BuildContext context) {
    final initial = (fallbackInitial ?? '').trim();
    return Text(
      initial.isNotEmpty ? initial[0].toUpperCase() : 'T',
      style: TfTypography.titleMd(TfColors.textSecondary(context)).copyWith(
        fontSize: size * 0.36,
      ),
    );
  }
}

/// Labeled text field aligned to design system tokens.
class TfTextField extends StatelessWidget {
  final String label;
  final TextEditingController controller;
  final String? hint;
  final int maxLines;
  final TextInputType keyboardType;
  final bool obscureText;
  final Widget? suffixIcon;
  final ValueChanged<String>? onSubmitted;
  final ValueChanged<String>? onChanged;

  const TfTextField({
    super.key,
    required this.label,
    required this.controller,
    this.hint,
    this.maxLines = 1,
    this.keyboardType = TextInputType.text,
    this.obscureText = false,
    this.suffixIcon,
    this.onSubmitted,
    this.onChanged,
  });

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(label, style: TfTypography.label(TfColors.textPrimary(context))),
        const SizedBox(height: 6),
        TextField(
          controller: controller,
          maxLines: maxLines,
          keyboardType: keyboardType,
          obscureText: obscureText,
          onSubmitted: onSubmitted,
          onChanged: onChanged,
          style: TfTypography.body(TfColors.textPrimary(context)),
          decoration: InputDecoration(
            hintText: hint,
            suffixIcon: suffixIcon,
          ),
        ),
      ],
    );
  }
}

/// Clean empty state.
class TfEmptyState extends StatelessWidget {
  final IconData icon;
  final String title;
  final String description;
  final String? actionLabel;
  final VoidCallback? onAction;

  const TfEmptyState({
    super.key,
    required this.icon,
    required this.title,
    required this.description,
    this.actionLabel,
    this.onAction,
  });

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(TfSpacing.xxxl),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 48,
              height: 48,
              decoration: BoxDecoration(
                color: TfColors.surfaceSecondary(context),
                borderRadius: TfRadius.lgAll,
                border: Border.all(color: TfColors.border(context)),
              ),
              alignment: Alignment.center,
              child: Icon(icon, size: TfIconSize.lg, color: TfColors.textSecondary(context)),
            ),
            const SizedBox(height: TfSpacing.lg),
            Text(
              title,
              textAlign: TextAlign.center,
              style: TfTypography.titleSm(TfColors.textPrimary(context)),
            ),
            const SizedBox(height: 6),
            Text(
              description,
              textAlign: TextAlign.center,
              style: TfTypography.caption(TfColors.textSecondary(context)),
            ),
            if (actionLabel != null && onAction != null) ...[
              const SizedBox(height: TfSpacing.lg),
              TfButton.primary(
                label: actionLabel!,
                onPressed: onAction,
                expand: false,
                compact: true,
              ),
            ],
          ],
        ),
      ),
    );
  }
}

/// Clean error state with retry action.
class TfErrorState extends StatelessWidget {
  final String title;
  final String message;
  final VoidCallback? onRetry;

  const TfErrorState({
    super.key,
    this.title = 'Unable to load',
    required this.message,
    this.onRetry,
  });

  @override
  Widget build(BuildContext context) {
    return TfEmptyState(
      icon: Icons.error_outline_rounded,
      title: title,
      description: message,
      actionLabel: onRetry != null ? 'Try again' : null,
      onAction: onRetry,
    );
  }
}

/// Consistent snackbar helper.
abstract final class TfSnackbar {
  static void show(
    BuildContext context,
    String message, {
    bool isError = false,
    bool isSuccess = false,
  }) {
    final bg = isError
        ? TfColors.error
        : isSuccess
            ? TfColors.success
            : TfColors.textPrimary(context);
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          content: Text(message, style: TfTypography.caption(Colors.white)),
          backgroundColor: bg,
          duration: const Duration(seconds: 3),
        ),
      );
  }
}

/// Clean confirmation dialog for destructive or important actions.
class TfConfirmDialog extends StatelessWidget {
  final String title;
  final String message;
  final String confirmLabel;
  final String cancelLabel;
  final bool destructive;

  const TfConfirmDialog({
    super.key,
    required this.title,
    required this.message,
    this.confirmLabel = 'Confirm',
    this.cancelLabel = 'Cancel',
    this.destructive = false,
  });

  static Future<bool> show(
    BuildContext context, {
    required String title,
    required String message,
    String confirmLabel = 'Confirm',
    String cancelLabel = 'Cancel',
    bool destructive = false,
  }) async {
    final result = await showDialog<bool>(
      context: context,
      builder: (_) => TfConfirmDialog(
        title: title,
        message: message,
        confirmLabel: confirmLabel,
        cancelLabel: cancelLabel,
        destructive: destructive,
      ),
    );
    return result ?? false;
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: Text(title, style: TfTypography.titleMd(TfColors.textPrimary(context))),
      content: Text(message, style: TfTypography.body(TfColors.textSecondary(context))),
      actionsPadding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
      actions: [
        TfButton.secondary(
          label: cancelLabel,
          compact: true,
          onPressed: () => Navigator.pop(context, false),
        ),
        destructive
            ? TfButton.destructive(
                label: confirmLabel,
                compact: true,
                onPressed: () => Navigator.pop(context, true),
              )
            : TfButton.primary(
                label: confirmLabel,
                expand: false,
                compact: true,
                onPressed: () => Navigator.pop(context, true),
              ),
      ],
    );
  }
}

/// Modern elevated white/dark card matching the Tapfolio homepage surface system.
class TfElevatedCard extends StatelessWidget {
  final Widget child;
  final EdgeInsetsGeometry? padding;
  final EdgeInsetsGeometry? margin;
  final double radius;

  const TfElevatedCard({
    super.key,
    required this.child,
    this.padding,
    this.margin,
    this.radius = 16,
  });

  @override
  Widget build(BuildContext context) {
    final isLight = TfColors.isLight(context);
    return Container(
      margin: margin,
      padding: padding,
      decoration: BoxDecoration(
        color: TfColors.background(context),
        borderRadius: BorderRadius.circular(radius),
        border: Border.all(color: TfColors.border(context), width: 1),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: isLight ? 0.035 : 0.24),
            blurRadius: 14,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: child,
    );
  }
}

/// Smooth, restrained fade + upward slide entrance (respects reduced motion).
class TfFadeSlide extends StatelessWidget {
  final Widget child;
  final int delayMs;

  const TfFadeSlide({
    super.key,
    required this.child,
    this.delayMs = 0,
  });

  @override
  Widget build(BuildContext context) {
    final reduced = MediaQuery.maybeDisableAnimationsOf(context) ?? false;
    if (reduced) return child;
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: 1),
      duration: Duration(milliseconds: 320 + delayMs),
      curve: Curves.easeOutCubic,
      builder: (_, value, c) {
        return Opacity(
          opacity: value,
          child: Transform.translate(
            offset: Offset(0, 12 * (1 - value)),
            child: c,
          ),
        );
      },
      child: child,
    );
  }
}
