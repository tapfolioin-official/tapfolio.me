import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../../../core/design_system/design_system.dart';

class DashboardTopBar extends StatelessWidget {
  final int unreadNotifications;
  final VoidCallback onNotificationTap;
  final VoidCallback? onShareTap;

  const DashboardTopBar({
    super.key,
    required this.unreadNotifications,
    required this.onNotificationTap,
    this.onShareTap,
  });

  @override
  Widget build(BuildContext context) {
    final bg = TfColors.background(context);
    final textColor = TfColors.textPrimary(context);
    final border = TfColors.border(context);

    return Container(
      height: 52,
      padding: const EdgeInsets.only(left: TfSpacing.lg, right: TfSpacing.sm),
      decoration: BoxDecoration(
        color: bg,
        border: Border(bottom: BorderSide(color: border, width: 1)),
      ),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              ClipRRect(
                borderRadius: BorderRadius.circular(7),
                child: Image.asset(
                  'assets/logo.png',
                  width: 26,
                  height: 26,
                  fit: BoxFit.contain,
                  errorBuilder: (_, _, _) => Container(
                    width: 26,
                    height: 26,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      color: TfColors.primary,
                      borderRadius: BorderRadius.circular(7),
                    ),
                    child: Text(
                      'T',
                      style: TfTypography.titleSm(Colors.white).copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 9),
              Text(
                'Tapfolio',
                style: TfTypography.titleMd(textColor).copyWith(
                  fontSize: 17,
                  fontWeight: FontWeight.w700,
                  letterSpacing: -0.35,
                ),
              ),
            ],
          ),
          Semantics(
            label: 'Notifications',
            button: true,
            child: InkWell(
              onTap: () {
                HapticFeedback.lightImpact();
                onNotificationTap();
              },
              borderRadius: TfRadius.mdAll,
              child: SizedBox(
                width: TfSize.touchTarget,
                height: TfSize.touchTarget,
                child: Center(
                  child: Stack(
                    clipBehavior: Clip.none,
                    children: [
                      Icon(
                        Icons.notifications_none_rounded,
                        color: textColor,
                        size: TfIconSize.lg,
                      ),
                      if (unreadNotifications > 0)
                        Positioned(
                          right: 1,
                          top: 1,
                          child: Container(
                            width: 7,
                            height: 7,
                            decoration: BoxDecoration(
                              color: TfColors.primary,
                              shape: BoxShape.circle,
                              border: Border.all(
                                color: bg,
                                width: 1.5,
                              ),
                            ),
                          ),
                        ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
