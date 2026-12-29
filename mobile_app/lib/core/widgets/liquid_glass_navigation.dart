import 'package:flutter/material.dart';
import '../design_system/design_system.dart';
import '../motion/app_motion.dart';

/// Modern, refined, animated bottom navigation bar for Tapfolio.
///
/// Features crisp white/dark surface, animated capsule selection indicator,
/// tactile spring press on the primary "+" button, and clean hairline border.
/// Keeps class name [LiquidGlassNavigation] for backward compatibility.
class LiquidGlassNavigation extends StatelessWidget {
  final int currentIndex;
  final ValueChanged<int> onItemSelected;
  final int pendingCount;
  final VoidCallback? onAddPressed;

  const LiquidGlassNavigation({
    super.key,
    required this.currentIndex,
    required this.onItemSelected,
    this.pendingCount = 0,
    this.onAddPressed,
  });

  @override
  Widget build(BuildContext context) {
    final isLight = TfColors.isLight(context);
    final bg = TfColors.background(context);
    final border = TfColors.border(context);
    final bottomPadding = MediaQuery.paddingOf(context).bottom;

    return DecoratedBox(
      decoration: BoxDecoration(
        color: bg,
        border: Border(top: BorderSide(color: border, width: 1)),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: isLight ? 0.04 : 0.30),
            blurRadius: 16,
            offset: const Offset(0, -4),
          ),
        ],
      ),
      child: Padding(
        padding: EdgeInsets.fromLTRB(
          10,
          7,
          10,
          bottomPadding > 0 ? bottomPadding : 10,
        ),
        child: SizedBox(
          height: 54,
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              Expanded(
                child: _NavItem(
                  index: 0,
                  currentIndex: currentIndex,
                  label: 'Home',
                  outlinedIcon: Icons.home_outlined,
                  activeIcon: Icons.home_rounded,
                  onTap: () => onItemSelected(0),
                ),
              ),
              Expanded(
                child: _NavItem(
                  index: 1,
                  currentIndex: currentIndex,
                  label: 'Connections',
                  outlinedIcon: Icons.people_outline_rounded,
                  activeIcon: Icons.people_rounded,
                  badgeCount: pendingCount,
                  onTap: () => onItemSelected(1),
                ),
              ),
              const SizedBox(width: 8),
              _CenterCreateButton(
                isSelected: currentIndex == 2,
                onTap: onAddPressed ?? () => onItemSelected(2),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: _NavItem(
                  index: 3,
                  currentIndex: currentIndex,
                  label: 'Leaderboard',
                  outlinedIcon: Icons.emoji_events_outlined,
                  activeIcon: Icons.emoji_events_rounded,
                  onTap: () => onItemSelected(3),
                ),
              ),
              Expanded(
                child: _NavItem(
                  index: 4,
                  currentIndex: currentIndex,
                  label: 'Profile',
                  outlinedIcon: Icons.person_outline_rounded,
                  activeIcon: Icons.person_rounded,
                  onTap: () => onItemSelected(4),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _NavItem extends StatelessWidget {
  final int index;
  final int currentIndex;
  final String label;
  final IconData outlinedIcon;
  final IconData activeIcon;
  final int badgeCount;
  final VoidCallback onTap;

  const _NavItem({
    required this.index,
    required this.currentIndex,
    required this.label,
    required this.outlinedIcon,
    required this.activeIcon,
    this.badgeCount = 0,
    required this.onTap,
  });

  bool get _isActive => currentIndex == index;

  @override
  Widget build(BuildContext context) {
    final color = _isActive ? TfColors.primary : TfColors.textSecondary(context);
    final pillColor = _isActive ? TfColors.primarySubtle(context) : Colors.transparent;

    return Semantics(
      label: label,
      selected: _isActive,
      button: true,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: () {
          TfHaptics.select();
          onTap();
        },
        child: AnimatedContainer(
          duration: TfMotionConfig.resolve(context, TfMotionDurations.standard),
          curve: TfMotionCurves.enter,
          height: 50,
          margin: const EdgeInsets.symmetric(horizontal: 2),
          decoration: BoxDecoration(
            color: pillColor,
            borderRadius: BorderRadius.circular(14),
          ),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Stack(
                clipBehavior: Clip.none,
                alignment: Alignment.center,
                children: [
                  AnimatedScale(
                    scale: (!TfMotionConfig.isReduced(context) && _isActive) ? 1.07 : 1.0,
                    duration: TfMotionConfig.resolve(context, TfMotionDurations.standard),
                    curve: TfMotionCurves.settle,
                    child: Icon(
                      _isActive ? activeIcon : outlinedIcon,
                      size: 21,
                      color: color,
                    ),
                  ),
                  if (badgeCount > 0)
                    Positioned(
                      top: -4,
                      right: -10,
                      child: AnimatedSwitcher(
                        duration: TfMotionConfig.resolve(context, TfMotionDurations.micro),
                        transitionBuilder: (child, anim) => ScaleTransition(scale: anim, child: child),
                        child: _NavBadge(key: ValueKey(badgeCount), count: badgeCount),
                      ),
                    ),
                ],
              ),
              const SizedBox(height: 3),
              AnimatedDefaultTextStyle(
                duration: TfMotionConfig.resolve(context, TfMotionDurations.standard),
                curve: TfMotionCurves.enter,
                style: TfTypography.micro(color).copyWith(
                  fontSize: 10,
                  fontWeight: _isActive ? FontWeight.w600 : FontWeight.w500,
                ),
                child: Text(
                  label,
                  maxLines: 1,
                  softWrap: false,
                  overflow: TextOverflow.ellipsis,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _CenterCreateButton extends StatefulWidget {
  final bool isSelected;
  final VoidCallback onTap;

  const _CenterCreateButton({
    required this.isSelected,
    required this.onTap,
  });

  @override
  State<_CenterCreateButton> createState() => _CenterCreateButtonState();
}

class _CenterCreateButtonState extends State<_CenterCreateButton> {
  bool _pressed = false;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: 'Create',
      button: true,
      child: GestureDetector(
        onTapDown: (_) => setState(() => _pressed = true),
        onTapCancel: () => setState(() => _pressed = false),
        onTapUp: (_) {
          setState(() => _pressed = false);
          TfHaptics.light();
          widget.onTap();
        },
        child: AnimatedScale(
          scale: (!TfMotionConfig.isReduced(context) && _pressed)
              ? TfMotionMetrics.pressScaleFab
              : 1.0,
          duration: TfMotionConfig.resolve(context, TfMotionDurations.instant),
          curve: TfMotionCurves.enter,
          child: Container(
            width: 48,
            height: 48,
            decoration: BoxDecoration(
              gradient: const LinearGradient(
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
                colors: [Color(0xFF2563EB), TfColors.primary],
              ),
              borderRadius: BorderRadius.circular(14),
              boxShadow: [
                BoxShadow(
                  color: TfColors.primary.withValues(alpha: widget.isSelected ? 0.45 : 0.28),
                  blurRadius: 12,
                  offset: const Offset(0, 4),
                ),
              ],
            ),
            alignment: Alignment.center,
            child: const Icon(
              Icons.add_rounded,
              color: Colors.white,
              size: 24,
            ),
          ),
        ),
      ),
    );
  }
}

class _NavBadge extends StatelessWidget {
  final int count;

  const _NavBadge({super.key, required this.count});

  @override
  Widget build(BuildContext context) {
    final text = count > 99 ? '99+' : '$count';
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 1),
      constraints: const BoxConstraints(minWidth: 15, minHeight: 15),
      decoration: BoxDecoration(
        color: TfColors.error,
        borderRadius: TfRadius.pillAll,
        border: Border.all(color: TfColors.background(context), width: 1.5),
      ),
      alignment: Alignment.center,
      child: Text(
        text,
        style: TfTypography.micro(Colors.white).copyWith(
          fontSize: 9,
          fontWeight: FontWeight.w700,
          height: 1,
        ),
        textAlign: TextAlign.center,
      ),
    );
  }
}
