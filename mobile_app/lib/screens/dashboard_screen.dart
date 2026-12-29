import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import '../core/design_system/design_system.dart';
import '../core/motion/app_motion.dart';
import '../models/profile.dart';
import '../models/card_item.dart';
import '../services/api_service.dart';
import '../core/widget/tapfolio_widget_service.dart';
import '../features/card_export/dialog/share_card_dialog.dart';
import '../features/card_export/models/profile_share_data.dart';
import '../features/card_export/widgets/share_via_qr_modal.dart';
import 'notification_screen.dart';
import 'profile_view_screen.dart';
import 'manage_socials_screen.dart';
import 'analytics_screen.dart';
import 'manage_cards_screen.dart';

import 'dashboard/widgets/dashboard_top_bar.dart';
import 'dashboard/widgets/hero_identity_qr_card.dart';
import 'dashboard/widgets/my_card_preview_card.dart';
import 'dashboard/widgets/primary_action_grid.dart';
import 'dashboard/widgets/discover_connections_row.dart';
import 'dashboard/widgets/instant_share_banner.dart';
import '../core/widgets/discover_connections_controller.dart';
import 'discover_connections_screen.dart';

class DashboardScreen extends StatefulWidget {
  const DashboardScreen({super.key});

  @override
  State<DashboardScreen> createState() => _DashboardScreenState();
}

class _DashboardScreenState extends State<DashboardScreen>
    with SingleTickerProviderStateMixin {
  final ApiService _apiService = ApiService();

  Profile? _profile;
  CardItem? _activeCard;
  int _unreadNotifications = 0;
  bool _loading = true;
  bool _leadCaptureEnabled = true;

  // Discover Connections Controller
  late final DiscoverConnectionsController _discoverCtrl;
  late final AnimationController _entranceCtrl;

  bool get _isLight => Theme.of(context).brightness == Brightness.light;

  @override
  void initState() {
    super.initState();
    _entranceCtrl = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 520),
    );
    _discoverCtrl = DiscoverConnectionsController(apiService: _apiService);
    _discoverCtrl.addListener(() {
      if (mounted) setState(() {});
    });
    // Hydrate immediately from cache so Home never blocks on a blank spinner
    final cached = _apiService.getCachedProfile();
    if (cached != null) {
      _profile = cached;
      _loading = false;
      _discoverCtrl.setProfile(cached);
      _entranceCtrl.forward();
    }
    _loadDashboardData();
  }

  @override
  void dispose() {
    _entranceCtrl.dispose();
    _discoverCtrl.dispose();
    super.dispose();
  }

  Widget _stagger(int index, Widget child) {
    final reduced = MediaQuery.maybeDisableAnimationsOf(context) ?? false;
    if (reduced) return child;
    final start = (index * 0.12).clamp(0.0, 0.6);
    final end = (start + 0.45).clamp(0.0, 1.0);
    final anim = CurvedAnimation(
      parent: _entranceCtrl,
      curve: Interval(start, end, curve: Curves.easeOutCubic),
    );
    return FadeTransition(
      opacity: anim,
      child: SlideTransition(
        position: Tween<Offset>(
          begin: const Offset(0, 0.05),
          end: Offset.zero,
        ).animate(anim),
        child: child,
      ),
    );
  }

  Future<void> _loadDashboardData() async {
    if (_profile == null && mounted) {
      setState(() => _loading = true);
    }
    try {
      // Load profile first without blocking on secondary calls
      await _fetchProfile().timeout(const Duration(seconds: 15));
      if (_profile != null) {
        _discoverCtrl.setProfile(_profile!);
      }
    } catch (e) {
      debugPrint('[DASHBOARD] _loadDashboardData profile error: $e');
    } finally {
      if (mounted) {
        setState(() => _loading = false);
        if (_profile != null && _entranceCtrl.value == 0) {
          _entranceCtrl.forward();
        }
      }
    }
    // Load secondary sections non-blocking in the background
    _fetchActiveCard();
    _fetchConnections();
    _fetchUnreadNotifications();
  }

  Future<void> _fetchProfile() async {
    try {
      final res = await _apiService.getProfile();
      if (res != null && res['profile'] != null) {
        if (mounted) {
          setState(() {
            _profile = res['profile'] as Profile;
          });
          // Update the home screen widget cache
          TapfolioWidgetService().updateProfileData(
            profile: _profile!,
          );
        }
      }
    } catch (e) {
      debugPrint('[DASHBOARD] _fetchProfile error: $e');
    }
  }

  Future<void> _fetchActiveCard() async {
    try {
      final cardRes = await _apiService.getCards();
      if (cardRes['activeCard'] != null) {
        if (mounted) {
          setState(() {
            _activeCard = cardRes['activeCard'] as CardItem;
            _leadCaptureEnabled = _activeCard?.collectLeads ?? true;
          });
        }
      }
    } catch (e) {
      debugPrint('[DASHBOARD] _fetchActiveCard error: $e');
    }
  }

  Future<void> _fetchConnections() async {
    try {
      final list = await _apiService.getConnections();
      final ids = list.map((c) => c.other.userId).toSet();
      _discoverCtrl.updateConnectedUserIds(ids);
    } catch (e) {
      debugPrint('[DASHBOARD] _fetchConnections error: $e');
    }
  }

  Future<void> _fetchUnreadNotifications() async {
    try {
      final list = await _apiService.getNotifications();
      final unread = list.where((n) => n.isRead != true).length;
      if (mounted) {
        setState(() => _unreadNotifications = unread);
      }
    } catch (e) {
      debugPrint('[DASHBOARD] _fetchUnreadNotifications error: $e');
    }
  }

  void _openShareDialog() {
    if (_profile == null) return;

    ProfileShareData shareData;
    if (_activeCard != null) {
      shareData = ProfileShareData.fromCardAndProfile(
        card: _activeCard!,
        profile: _profile!,
        baseUrl: _apiService.baseUrl,
      );
    } else {
      final publicLink = '${_apiService.baseUrl}/connect/${_profile!.username}';
      shareData = ProfileShareData(
        name: _profile!.name,
        tagline: _profile!.tagline,
        avatar: _profile!.avatar,
        profileUrl: publicLink,
        baseUrl: _apiService.baseUrl,
        isPremium: _profile!.isPremium,
        isOnline: _profile!.isOnline,
        location: _profile!.location,
        bio: _profile!.bio,
        tags: _profile!.tags,
        socials: _profile!.socials,
      );
    }

    ShareCardDialog.show(
      context,
      name: shareData.name,
      tagline: shareData.tagline,
      avatar: shareData.avatar,
      profileUrl: shareData.profileUrl,
      baseUrl: shareData.baseUrl,
      isPremium: shareData.isPremium,
      isOnline: shareData.isOnline,
      location: shareData.location,
      bio: shareData.bio,
      tags: shareData.tags,
      socials: shareData.socials,
    );
  }

  /// Directly opens the verified high-res QR code with active card URL link modal.
  void _openDirectQrDialog() {
    if (_profile == null) return;

    ProfileShareData shareData;
    if (_activeCard != null) {
      shareData = ProfileShareData.fromCardAndProfile(
        card: _activeCard!,
        profile: _profile!,
        baseUrl: _apiService.baseUrl,
      );
    } else {
      final publicLink = '${_apiService.baseUrl}/connect/${_profile!.username}';
      shareData = ProfileShareData(
        name: _profile!.name,
        tagline: _profile!.tagline,
        avatar: _profile!.avatar,
        profileUrl: publicLink,
        baseUrl: _apiService.baseUrl,
        isPremium: _profile!.isPremium,
        isOnline: _profile!.isOnline,
        location: _profile!.location,
        bio: _profile!.bio,
        tags: _profile!.tags,
        socials: _profile!.socials,
      );
    }

    ShareViaQrModal.show(context, shareData);
  }

  void _openNotifications() {
    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => NotificationScreen(
          onUnreadCountChanged: (cnt) {
            if (mounted) setState(() => _unreadNotifications = cnt);
          },
        ),
      ),
    ).then((_) => _fetchUnreadNotifications());
  }

  Future<void> _openProfilePreview() async {
    if (_profile == null) return;
    final publicLink = _activeCard != null
        ? _activeCard!.shareUrl(_apiService.baseUrl, _profile!.username)
        : '${_apiService.baseUrl}/connect/${_profile!.username}';
    final uri = Uri.parse(publicLink);
    try {
      if (await canLaunchUrl(uri)) {
        await launchUrl(uri, mode: LaunchMode.inAppBrowserView);
      } else {
        await launchUrl(uri, mode: LaunchMode.externalApplication);
      }
    } catch (e) {
      debugPrint('[PREVIEW] Error opening profile web view: $e');
    }
  }

  void _openAnalytics() {
    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => AnalyticsScreen(initialProfile: _profile),
      ),
    ).then((_) => _fetchProfile());
  }

  void _openManageCards() {
    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => ManageCardsScreen(initialProfile: _profile),
      ),
    ).then((res) {
      if (res is CardItem) {
        if (mounted) {
          setState(() {
            _activeCard = res;
            _leadCaptureEnabled = res.collectLeads;
          });
        }
      }
      _fetchActiveCard();
      _fetchProfile();
    });
  }

  void _openCardOptionsMenu() {
    showModalBottomSheet(
      context: context,
      backgroundColor: TfColors.background(context),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(TfRadius.xl)),
      ),
      builder: (sheetCtx) {
        return SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(TfSpacing.lg, TfSpacing.md, TfSpacing.lg, TfSpacing.lg),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Container(
                  width: 36,
                  height: 4,
                  margin: const EdgeInsets.only(bottom: TfSpacing.md),
                  decoration: BoxDecoration(
                    color: TfColors.borderStrong(context),
                    borderRadius: TfRadius.pillAll,
                  ),
                ),
                TfGroupedList(
                  children: [
                    TfListRow(
                      title: 'Refresh data',
                      subtitle: 'Sync latest profile and card status',
                      icon: Icons.refresh_rounded,
                      onTap: () {
                        Navigator.pop(sheetCtx);
                        _loadDashboardData();
                      },
                    ),
                    TfListRow(
                      title: 'Manage cards',
                      subtitle: 'Create, switch, or edit NFC cards',
                      icon: Icons.credit_card_outlined,
                      onTap: () {
                        Navigator.pop(sheetCtx);
                        _openManageCards();
                      },
                    ),
                    TfListRow(
                      title: 'Preview public profile',
                      subtitle: 'Open your live Tapfolio link',
                      icon: Icons.open_in_new_rounded,
                      onTap: () {
                        Navigator.pop(sheetCtx);
                        _openProfilePreview();
                      },
                    ),
                  ],
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  void _openManageSocials() {
    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => const ManageSocialsScreen(),
      ),
    ).then((_) => _fetchProfile());
  }

  void _onDiscoverUserSelected(DiscoverUserItem user) {
    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => ProfileViewScreen(
          userId: user.userId,
          username: user.username,
        ),
      ),
    );
  }

  Widget _buildLoadingSkeleton(BuildContext context) {
    return Scaffold(
      backgroundColor: TfColors.surfaceSecondary(context),
      body: SafeArea(
        bottom: false,
        child: Column(
          children: [
            DashboardTopBar(
              unreadNotifications: 0,
              onNotificationTap: _openNotifications,
            ),
            Expanded(
              child: Padding(
                padding: const EdgeInsets.all(TfSpacing.lg),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        const TfSkeletonBox(
                          width: 48,
                          height: 48,
                          shape: BoxShape.circle,
                        ),
                        const SizedBox(width: 12),
                        const Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            TfSkeletonBox(width: 148, height: 14),
                            SizedBox(height: 6),
                            TfSkeletonBox(width: 100, height: 10),
                          ],
                        ),
                      ],
                    ),
                    const SizedBox(height: 20),
                    AspectRatio(
                      aspectRatio: 1.66,
                      child: TfSkeletonBox(
                        width: double.infinity,
                        height: 200,
                        borderRadius: TfRadius.xlAll,
                      ),
                    ),
                    const SizedBox(height: 12),
                    TfSkeletonBox(
                      height: 92,
                      width: double.infinity,
                      borderRadius: TfRadius.lgAll,
                    ),
                    const SizedBox(height: 12),
                    Row(
                      children: List.generate(4, (i) {
                        return Expanded(
                          child: Padding(
                            padding: EdgeInsets.only(left: i == 0 ? 0 : 8),
                            child: TfSkeletonBox(
                              height: 60,
                              borderRadius: TfRadius.mdAll,
                            ),
                          ),
                        );
                      }),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return _buildLoadingSkeleton(context);
    }

    if (_profile == null) {
      return Scaffold(
        backgroundColor: TfColors.surfaceSecondary(context),
        body: SafeArea(
          bottom: false,
          child: Column(
            children: [
              DashboardTopBar(
                unreadNotifications: _unreadNotifications,
                onNotificationTap: _openNotifications,
              ),
              Expanded(
                child: TfErrorState(
                  title: 'Unable to load your profile',
                  message: 'Check your connection and try again.',
                  onRetry: _loadDashboardData,
                ),
              ),
            ],
          ),
        ),
      );
    }

    final p = _profile!;
    final publicLink = _activeCard != null
        ? _activeCard!.shareUrl(_apiService.baseUrl, p.username)
        : '${_apiService.baseUrl}/connect/${p.username}';

    return Scaffold(
      backgroundColor: _isLight ? TfColors.surfaceSecondaryLight : TfColors.backgroundDark,
      body: SafeArea(
        bottom: false,
        child: Column(
          children: [
            // Pinned compact header (no pull-to-refresh spacer or overscroll gap)
            DashboardTopBar(
              unreadNotifications: _unreadNotifications,
              onNotificationTap: _openNotifications,
            ),
            Expanded(
              child: SingleChildScrollView(
                physics: const ClampingScrollPhysics(),
                padding: const EdgeInsets.only(bottom: TfSpacing.xl),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    // 1. Refined Profile Overview + compact QR action
                    _stagger(
                      0,
                      HeroIdentityQrCard(
                        name: p.name.isNotEmpty
                            ? p.name
                            : ((_activeCard?.name.isNotEmpty == true &&
                                    _activeCard!.name.toLowerCase() != 'my card')
                                ? _activeCard!.name
                                : 'Tapfolio User'),
                        avatar: _activeCard?.avatar ?? p.avatar,
                        baseUrl: _apiService.baseUrl,
                        publicUrl: publicLink,
                        isOnline: p.isOnline,
                        onProfileTap: _openProfilePreview,
                        onQrTap: _openDirectQrDialog,
                      ),
                    ),

                    // 2. Centerpiece 3D Interactive NFC Identity Card + Management
                    _stagger(
                      1,
                      MyCardPreviewCard(
                        profile: p,
                        card: _activeCard,
                        isLeadCaptureEnabled: _leadCaptureEnabled,
                        onToggleLeadCapture: (val) {
                          setState(() => _leadCaptureEnabled = val);
                          if (_activeCard != null) {
                            _apiService.toggleCardLeadCapture(_activeCard!.id, val);
                          }
                        },
                        onPreviewTap: _openProfilePreview,
                        onOptionsTap: _openCardOptionsMenu,
                        onAddSocialTap: _openManageSocials,
                      ),
                    ),

                    // 3. Modern Tactile Quick Actions
                    _stagger(
                      2,
                      PrimaryActionGrid(
                        onShareTap: _openShareDialog,
                        onAnalyticsTap: _openAnalytics,
                        onPreviewTap: _openProfilePreview,
                        onManageCardsTap: _openManageCards,
                      ),
                    ),

                    // 4. Discover Connections
                    _stagger(
                      3,
                      DiscoverConnectionsRow(
                        discoverUsers: _discoverCtrl.discoverUsers,
                        connectedUserIds: _discoverCtrl.connectedUserIds,
                        connectingUserIds: _discoverCtrl.connectingUserIds,
                        baseUrl: _apiService.baseUrl,
                        isLoading: _loading && _discoverCtrl.discoverUsers.isEmpty,
                        onViewAllTap: _openDiscoverConnectionsScreen,
                        onUserTap: _onDiscoverUserSelected,
                        onConnectTap: (user) => _discoverCtrl.connectUser(user, context),
                      ),
                    ),

                    // 5. Modern Deep-Cobalt Quick Share Card
                    _stagger(
                      4,
                      InstantShareBanner(
                        onShareNowTap: _openDirectQrDialog,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  // Open full-screen Discover Connections
  void _openDiscoverConnectionsScreen() {
    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => DiscoverConnectionsScreen(controller: _discoverCtrl),
      ),
    );
  }
}
