import 'package:flutter/material.dart';
import '../../../core/design_system/design_system.dart';
import '../../../core/motion/app_motion.dart';

/// Home greeting header matching the Tapfolio All-Screens design board:
/// "Hello, <FirstName>" + "Let's grow your network" with compact QR action.
class HeroIdentityQrCard extends StatelessWidget {
  final String name;
  final String? avatar;
  final String baseUrl;
  final String publicUrl;
  final bool isOnline;
  final VoidCallback onProfileTap;
  final VoidCallback onQrTap;

  const HeroIdentityQrCard({
    super.key,
    required this.name,
    this.avatar,
    required this.baseUrl,
    required this.publicUrl,
    this.isOnline = true,
    required this.onProfileTap,
    required this.onQrTap,
  });

  @override
  Widget build(BuildContext context) {
    final firstName = name.trim().split(RegExp(r'\s+')).first;
    final greetingName = firstName.isNotEmpty ? firstName : 'there';

    return Padding(
      padding: const EdgeInsets.fromLTRB(TfSpacing.lg, TfSpacing.lg, TfSpacing.lg, TfSpacing.md),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.center,
        children: [
          Expanded(
            child: InkWell(
              onTap: () {
                TfHaptics.light();
                onProfileTap();
              },
              borderRadius: TfRadius.mdAll,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    'Hello, $greetingName',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TfTypography.display(TfColors.textPrimary(context)).copyWith(
                      fontSize: 24,
                      fontWeight: FontWeight.w700,
                      letterSpacing: -0.6,
                    ),
                  ),
                  const SizedBox(height: 3),
                  Text(
                    "Let's grow your network",
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TfTypography.body(TfColors.textSecondary(context)).copyWith(
                      fontSize: 13.5,
                    ),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(width: 12),
          TfPressable(
            semanticLabel: 'Tap to scan or share QR code',
            pressedScale: TfMotionMetrics.pressScaleCompact,
            enforceMinTouchTarget: true,
            onTap: onQrTap,
            child: Container(
              height: 40,
              padding: const EdgeInsets.symmetric(horizontal: 12),
              decoration: BoxDecoration(
                color: TfColors.primarySubtle(context),
                borderRadius: BorderRadius.circular(12),
              ),
              child: const Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(
                    Icons.qr_code_2_rounded,
                    size: 19,
                    color: TfColors.primary,
                  ),
                  SizedBox(width: 5),
                  Text(
                    'QR',
                    style: TextStyle(
                      fontSize: 12.5,
                      fontWeight: FontWeight.w700,
                      color: TfColors.primary,
                    ),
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
