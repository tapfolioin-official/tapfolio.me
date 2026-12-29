import 'package:flutter/material.dart';
import '../../../core/design_system/design_system.dart';
import '../../../core/motion/app_motion.dart';

class PrimaryActionGrid extends StatelessWidget {
  final VoidCallback onShareTap;
  final VoidCallback onAnalyticsTap;
  final VoidCallback onPreviewTap;
  final VoidCallback onManageCardsTap;

  const PrimaryActionGrid({
    super.key,
    required this.onShareTap,
    required this.onAnalyticsTap,
    required this.onPreviewTap,
    required this.onManageCardsTap,
  });

  @override
  Widget build(BuildContext context) {
    final actions = [
      _ActionItem(label: 'Share', icon: Icons.ios_share_rounded, onTap: onShareTap),
      _ActionItem(label: 'Analytics', icon: Icons.bar_chart_rounded, onTap: onAnalyticsTap),
      _ActionItem(label: 'Preview', icon: Icons.visibility_outlined, onTap: onPreviewTap),
      _ActionItem(label: 'Cards', icon: Icons.credit_card_outlined, onTap: onManageCardsTap),
    ];

    return Padding(
      padding: const EdgeInsets.fromLTRB(TfSpacing.lg, TfSpacing.md, TfSpacing.lg, TfSpacing.xs),
      child: Row(
        children: [
          for (int i = 0; i < actions.length; i++) ...[
            if (i > 0) const SizedBox(width: 9),
            Expanded(child: _PressableActionTile(item: actions[i])),
          ],
        ],
      ),
    );
  }
}

class _PressableActionTile extends StatelessWidget {
  final _ActionItem item;

  const _PressableActionTile({required this.item});

  @override
  Widget build(BuildContext context) {
    final isLight = TfColors.isLight(context);
    return TfPressable(
      semanticLabel: item.label,
      pressedScale: TfMotionMetrics.pressScaleCompact,
      onTap: item.onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 12),
        decoration: BoxDecoration(
          color: TfColors.background(context),
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: TfColors.border(context), width: 1),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withValues(alpha: isLight ? 0.035 : 0.22),
              blurRadius: 12,
              offset: const Offset(0, 4),
            ),
          ],
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 34,
              height: 34,
              decoration: BoxDecoration(
                color: TfColors.primarySubtle(context),
                borderRadius: BorderRadius.circular(10),
              ),
              alignment: Alignment.center,
              child: Icon(
                item.icon,
                size: 18,
                color: TfColors.primary,
              ),
            ),
            const SizedBox(height: 7),
            Text(
              item.label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TfTypography.micro(TfColors.textPrimary(context)).copyWith(
                fontWeight: FontWeight.w600,
                fontSize: 11.5,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _ActionItem {
  final String label;
  final IconData icon;
  final VoidCallback onTap;

  const _ActionItem({
    required this.label,
    required this.icon,
    required this.onTap,
  });
}
