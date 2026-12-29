import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../../../core/design_system/design_system.dart';
import '../../../core/utils/image_helper.dart';
import '../../../models/connection.dart';
import '../../../models/profile.dart';

class DiscoverUserItem {
  final int userId;
  final String username;
  final String name;
  final String avatar;
  final String tagline;
  final String? location;
  final List<String> tags;
  final bool isPremium;
  final int mutualCount;

  const DiscoverUserItem({
    required this.userId,
    required this.username,
    required this.name,
    required this.avatar,
    required this.tagline,
    this.location,
    this.tags = const [],
    this.isPremium = false,
    this.mutualCount = 0,
  });

  factory DiscoverUserItem.fromProfile(Profile p) => DiscoverUserItem(
        userId: p.userId,
        username: p.username,
        name: p.name.isNotEmpty ? p.name : p.username,
        avatar: p.avatar,
        tagline: p.tagline,
        location: p.location,
        tags: p.tags.map((t) => t.text).where((t) => t.isNotEmpty).toList(),
        isPremium: p.isPremium,
        mutualCount: 0,
      );

  factory DiscoverUserItem.fromConnection(Connection c) => DiscoverUserItem(
        userId: c.other.userId,
        username: c.other.name ?? 'user_${c.other.userId}',
        name: (c.other.name != null && c.other.name!.isNotEmpty)
            ? c.other.name!
            : 'User',
        avatar: c.other.avatar,
        tagline: c.other.tagline,
      );
}

class DiscoverConnectionsRow extends StatelessWidget {
  final List<DiscoverUserItem> discoverUsers;
  final Set<int> connectedUserIds;
  final Set<int> connectingUserIds;
  final String baseUrl;
  final bool isLoading;
  final VoidCallback onViewAllTap;
  final Function(DiscoverUserItem) onUserTap;
  final Function(DiscoverUserItem) onConnectTap;

  const DiscoverConnectionsRow({
    super.key,
    required this.discoverUsers,
    required this.connectedUserIds,
    this.connectingUserIds = const {},
    required this.baseUrl,
    this.isLoading = false,
    required this.onViewAllTap,
    required this.onUserTap,
    required this.onConnectTap,
  });

  @override
  Widget build(BuildContext context) {
    final isLight = TfColors.isLight(context);
    return Padding(
      padding: const EdgeInsets.fromLTRB(TfSpacing.lg, TfSpacing.md, TfSpacing.lg, TfSpacing.sm),
      child: Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: TfColors.background(context),
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: TfColors.border(context), width: 1),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withValues(alpha: isLight ? 0.035 : 0.22),
              blurRadius: 14,
              offset: const Offset(0, 4),
            ),
          ],
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
          TfSectionHeader(
            title: 'Discover Connections',
            actionLabel: 'View all',
            onActionTap: onViewAllTap,
            padding: const EdgeInsets.only(bottom: TfSpacing.md),
          ),
          if (isLoading)
            _buildLoadingSkeletons(context)
          else if (discoverUsers.isEmpty)
            TfSurface(
              padding: const EdgeInsets.all(TfSpacing.lg),
              child: Center(
                child: Text(
                  'No new connections yet',
                  style: TfTypography.caption(TfColors.textSecondary(context)),
                ),
              ),
            )
          else
            SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              physics: const BouncingScrollPhysics(),
              child: Row(
                children: [
                  for (final user in discoverUsers) ...[
                    DiscoverConnectionAvatar(
                      user: user,
                      isConnected: connectedUserIds.contains(user.userId),
                      isConnecting: connectingUserIds.contains(user.userId),
                      baseUrl: baseUrl,
                      titleColor: TfColors.textPrimary(context),
                      subColor: TfColors.textSecondary(context),
                      isLight: TfColors.isLight(context),
                      onProfileTap: () => onUserTap(user),
                      onConnectTap: () => onConnectTap(user),
                    ),
                    const SizedBox(width: 12),
                  ],
                ],
              ),
            ),
        ],
        ),
      ),
    );
  }

  Widget _buildLoadingSkeletons(BuildContext context) {
    final shimmerBg = TfColors.surfaceTertiary(context);
    return Row(
      children: List.generate(4, (index) {
        return Padding(
          padding: const EdgeInsets.only(right: 12),
          child: SizedBox(
            width: 72,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Container(
                  width: 48,
                  height: 48,
                  decoration: BoxDecoration(color: shimmerBg, shape: BoxShape.circle),
                ),
                const SizedBox(height: 8),
                Container(
                  width: 52,
                  height: 10,
                  decoration: BoxDecoration(color: shimmerBg, borderRadius: TfRadius.smAll),
                ),
              ],
            ),
          ),
        );
      }),
    );
  }
}

class DiscoverConnectionAvatar extends StatelessWidget {
  final DiscoverUserItem user;
  final bool isConnected;
  final bool isConnecting;
  final String baseUrl;
  final Color titleColor;
  final Color subColor;
  final bool isLight;
  final VoidCallback onProfileTap;
  final VoidCallback onConnectTap;

  const DiscoverConnectionAvatar({
    super.key,
    required this.user,
    required this.isConnected,
    this.isConnecting = false,
    required this.baseUrl,
    required this.titleColor,
    required this.subColor,
    required this.isLight,
    required this.onProfileTap,
    required this.onConnectTap,
  });

  @override
  Widget build(BuildContext context) {
    final avatarProvider = getAvatarImage(user.avatar, baseUrl);

    return InkWell(
      onTap: () {
        HapticFeedback.lightImpact();
        onProfileTap();
      },
      borderRadius: TfRadius.mdAll,
      child: SizedBox(
        width: 72,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Stack(
              clipBehavior: Clip.none,
              children: [
                TfAvatar(
                  image: avatarProvider,
                  fallbackInitial: user.name,
                  size: 48,
                ),
                Positioned(
                  right: -2,
                  bottom: -2,
                  child: GestureDetector(
                    onTap: () {
                      HapticFeedback.lightImpact();
                      if (!isConnected && !isConnecting) {
                        onConnectTap();
                      } else {
                        onProfileTap();
                      }
                    },
                    child: Container(
                      width: 18,
                      height: 18,
                      decoration: BoxDecoration(
                        color: isConnected ? TfColors.successDot : TfColors.primary,
                        shape: BoxShape.circle,
                        border: Border.all(
                          color: TfColors.background(context),
                          width: 1.5,
                        ),
                      ),
                      alignment: Alignment.center,
                      child: isConnecting
                          ? const SizedBox(
                              width: 9,
                              height: 9,
                              child: CircularProgressIndicator(
                                strokeWidth: 1.5,
                                color: Colors.white,
                              ),
                            )
                          : Icon(
                              isConnected ? Icons.check_rounded : Icons.add_rounded,
                              color: Colors.white,
                              size: 11,
                            ),
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 6),
            Text(
              user.name,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              textAlign: TextAlign.center,
              style: TfTypography.micro(titleColor).copyWith(fontWeight: FontWeight.w500),
            ),
          ],
        ),
      ),
    );
  }
}
