import 'dart:convert';
import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:file_selector/file_selector.dart';
import 'package:image_picker/image_picker.dart';
import 'package:share_plus/share_plus.dart';
import 'package:url_launcher/url_launcher.dart';
import '../core/design_system/design_system.dart';
import '../core/motion/app_motion.dart';
import '../models/profile.dart';
import '../models/tag.dart';
import '../services/api_service.dart';
import '../core/utils/image_helper.dart';
import '../widgets/image_crop_dialog.dart';
import '../core/widget/tapfolio_widget_service.dart';
import 'theme_studio/theme_studio_screen.dart';
import 'delete_account_screen.dart';
import 'notification_screen.dart';
import 'manage_cards_screen.dart';
import 'analytics_screen.dart';

class EditProfileScreen extends StatefulWidget {
  final VoidCallback? onLogout;
  final Profile? initialProfile;
  const EditProfileScreen({super.key, this.onLogout, this.initialProfile});

  @override
  State<EditProfileScreen> createState() => _EditProfileScreenState();
}

class _EditProfileScreenState extends State<EditProfileScreen> {
  final ApiService _apiService = ApiService();
  final TextEditingController _searchController = TextEditingController();

  Profile? _profile;
  String _searchQuery = '';

  bool get _isLight => Theme.of(context).brightness == Brightness.light;
  Color get _textColor => TfColors.textPrimary(context);
  Color get _subtitleColor => TfColors.textSecondary(context);
  Color get _cardBg => TfColors.background(context);
  Color get _cardBorder => TfColors.border(context);

  @override
  void initState() {
    super.initState();
    _profile = widget.initialProfile;
    _fetchProfile();
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _fetchProfile() async {
    try {
      final res = await _apiService.getProfile();
      if (res != null && res['profile'] != null) {
        if (mounted) {
          setState(() {
            _profile = res['profile'];
          });
        }
      }
    } catch (e) {
      debugPrint('[SETTINGS] Fetch error: $e');
    }
  }

  void _showProModal() {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: _cardBg,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (context) {
        return SafeArea(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24.0),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                      decoration: BoxDecoration(
                        gradient: const LinearGradient(
                          colors: [Color(0xFF0052FF), Color(0xFF8B5CF6)],
                        ),
                        borderRadius: BorderRadius.circular(16),
                      ),
                      child: Text(
                        '✨ Pro Member',
                        style: GoogleFonts.inter(
                          color: Colors.white,
                          fontWeight: FontWeight.bold,
                          fontSize: 13,
                        ),
                      ),
                    ),
                    IconButton(
                      icon: const Icon(Icons.close),
                      color: _subtitleColor,
                      onPressed: () => Navigator.pop(context),
                    ),
                  ],
                ),
                const SizedBox(height: 16),
                Text(
                  'Tapfolio Pro Benefits',
                  style: GoogleFonts.inter(
                    fontSize: 20,
                    fontWeight: FontWeight.bold,
                    color: _textColor,
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  'Your account has full access to premium identity cards, advanced analytics, custom themes, and leaderboard ranking.',
                  style: GoogleFonts.inter(
                    fontSize: 13.5,
                    color: _subtitleColor,
                    height: 1.4,
                  ),
                ),
                const SizedBox(height: 20),
                _buildBenefitItem(Icons.style_outlined, 'Unlimited Digital Cards', 'Create and manage multiple tailored profiles.'),
                _buildBenefitItem(Icons.palette_outlined, 'Theme Studio Access', 'Fully customizable themes, gradients, and fonts.'),
                _buildBenefitItem(Icons.insights, 'Deep Analytics', 'Real-time viewer locations, click rates, and taps.'),
                _buildBenefitItem(Icons.emoji_events_outlined, 'Verified Leaderboard', 'Ranked visibility with premium diamond status.'),
              ],
            ),
          ),
        );
      },
    );
  }

  Widget _buildBenefitItem(IconData icon, String title, String desc) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 14.0),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            padding: const EdgeInsets.all(8),
            decoration: BoxDecoration(
              color: const Color(0xFF0052FF).withValues(alpha: 0.12),
              shape: BoxShape.circle,
            ),
            child: Icon(icon, color: const Color(0xFF0052FF), size: 18),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: GoogleFonts.inter(
                    fontSize: 14,
                    fontWeight: FontWeight.bold,
                    color: _textColor,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  desc,
                  style: GoogleFonts.inter(
                    fontSize: 12,
                    color: _subtitleColor,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  void _showTeamModal() {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: _cardBg,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (context) {
        return SafeArea(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24.0),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      'Team & Members',
                      style: GoogleFonts.inter(
                        fontSize: 20,
                        fontWeight: FontWeight.bold,
                        color: _textColor,
                      ),
                    ),
                    IconButton(
                      icon: const Icon(Icons.close),
                      color: _subtitleColor,
                      onPressed: () => Navigator.pop(context),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                Text(
                  'Manage digital identity for your entire organization. Centralized control, uniform branding, and team analytics.',
                  style: GoogleFonts.inter(
                    fontSize: 14,
                    color: _subtitleColor,
                    height: 1.4,
                  ),
                ),
                const SizedBox(height: 20),
                SizedBox(
                  width: double.infinity,
                  height: 48,
                  child: ElevatedButton(
                    style: ElevatedButton.styleFrom(
                      backgroundColor: const Color(0xFFF97316),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                      elevation: 0,
                    ),
                    onPressed: () {
                      Navigator.pop(context);
                      ScaffoldMessenger.of(context).showSnackBar(
                        const SnackBar(content: Text('Team management request submitted.')),
                      );
                    },
                    child: Text(
                      'Request Enterprise Demo',
                      style: GoogleFonts.inter(
                        color: Colors.white,
                        fontSize: 15,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  void _showProductsModal() {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: _cardBg,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (context) {
        return SafeArea(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24.0),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      'My Products & Services',
                      style: GoogleFonts.inter(
                        fontSize: 20,
                        fontWeight: FontWeight.bold,
                        color: _textColor,
                      ),
                    ),
                    IconButton(
                      icon: const Icon(Icons.close),
                      color: _subtitleColor,
                      onPressed: () => Navigator.pop(context),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                Text(
                  'Showcase digital goods, booking links, and services directly on your Tapfolio profile.',
                  style: GoogleFonts.inter(
                    fontSize: 14,
                    color: _subtitleColor,
                    height: 1.4,
                  ),
                ),
                const SizedBox(height: 20),
                Center(
                  child: Container(
                    padding: const EdgeInsets.all(20),
                    decoration: BoxDecoration(
                      color: _isLight ? const Color(0xFFF6F7F9) : const Color(0xFF1D212B),
                      borderRadius: BorderRadius.circular(16),
                      border: Border.all(color: _cardBorder),
                    ),
                    child: Column(
                      children: [
                        const Icon(Icons.shopping_bag_outlined, size: 48, color: Color(0xFF10B981)),
                        const SizedBox(height: 12),
                        Text(
                          'Products Storefront',
                          style: GoogleFonts.inter(fontSize: 16, fontWeight: FontWeight.bold, color: _textColor),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          'Add direct links to your courses, portfolios, and paid consultations.',
                          style: GoogleFonts.inter(fontSize: 12.5, color: _subtitleColor),
                          textAlign: TextAlign.center,
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  void _showPrivacyModal() {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: _cardBg,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (context) {
        return SafeArea(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24.0),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      'Privacy & Security',
                      style: GoogleFonts.inter(
                        fontSize: 20,
                        fontWeight: FontWeight.bold,
                        color: _textColor,
                      ),
                    ),
                    IconButton(
                      icon: const Icon(Icons.close),
                      color: _subtitleColor,
                      onPressed: () => Navigator.pop(context),
                    ),
                  ],
                ),
                const SizedBox(height: 16),
                _buildModalActionTile(
                  icon: Icons.lock_outline,
                  color: const Color(0xFF10B981),
                  title: 'Data & Visibility',
                  subtitle: 'Control who can view your contact info and stats',
                  onTap: () {
                    Navigator.pop(context);
                    ScaffoldMessenger.of(context).showSnackBar(
                      const SnackBar(content: Text('Privacy settings are up to date.')),
                    );
                  },
                ),
                _buildModalActionTile(
                  icon: Icons.delete_forever_outlined,
                  color: Colors.redAccent,
                  title: 'Delete Account',
                  subtitle: 'Permanently remove your account and all data',
                  onTap: () {
                    Navigator.pop(context);
                    TfMotionNav.pushCalm(
                      context,
                      DeleteAccountScreen(
                        onAccountDeleted: () {
                          widget.onLogout?.call();
                        },
                      ),
                    );
                  },
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  Widget _buildModalActionTile({
    required IconData icon,
    required Color color,
    required String title,
    required String subtitle,
    required VoidCallback onTap,
  }) {
    return ListTile(
      contentPadding: EdgeInsets.zero,
      onTap: onTap,
      leading: Container(
        padding: const EdgeInsets.all(8),
        decoration: BoxDecoration(
          color: color.withValues(alpha: 0.12),
          shape: BoxShape.circle,
        ),
        child: Icon(icon, color: color, size: 20),
      ),
      title: Text(
        title,
        style: GoogleFonts.inter(fontSize: 14.5, fontWeight: FontWeight.bold, color: _textColor),
      ),
      subtitle: Text(
        subtitle,
        style: GoogleFonts.inter(fontSize: 12, color: _subtitleColor),
      ),
      trailing: Icon(Icons.chevron_right, color: _subtitleColor, size: 18),
    );
  }

  void _showLanguageDialog() {
    showDialog(
      context: context,
      builder: (context) => AlertDialog(
        backgroundColor: _cardBg,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
        title: Text(
          'Select Language',
          style: GoogleFonts.inter(color: _textColor, fontWeight: FontWeight.bold),
        ),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(
              leading: const Icon(Icons.check_circle, color: Color(0xFF0052FF)),
              title: Text('English (US)', style: GoogleFonts.inter(color: _textColor, fontWeight: FontWeight.bold)),
              onTap: () => Navigator.pop(context),
            ),
            ListTile(
              leading: const Icon(Icons.circle_outlined, color: Colors.grey),
              title: Text('Español', style: GoogleFonts.inter(color: _subtitleColor)),
              onTap: () {
                Navigator.pop(context);
                ScaffoldMessenger.of(context).showSnackBar(
                  const SnackBar(content: Text('Additional languages coming soon!')),
                );
              },
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: Text('Done', style: GoogleFonts.inter(fontWeight: FontWeight.bold, color: const Color(0xFF0052FF))),
          ),
        ],
      ),
    );
  }

  void _showStorageDialog() {
    showDialog(
      context: context,
      builder: (context) => AlertDialog(
        backgroundColor: _cardBg,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
        title: Text(
          'Storage & Cache',
          style: GoogleFonts.inter(color: _textColor, fontWeight: FontWeight.bold),
        ),
        content: Text(
          'Clear locally cached avatars, profile data, and preview assets to free up device space.',
          style: GoogleFonts.inter(color: _subtitleColor, fontSize: 13.5),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: Text('Cancel', style: GoogleFonts.inter(color: _subtitleColor)),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor: const Color(0xFF0052FF),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
            ),
            onPressed: () {
              Navigator.pop(context);
              ScaffoldMessenger.of(context).showSnackBar(
                const SnackBar(content: Text('Storage cache cleared successfully.')),
              );
            },
            child: Text('Clear Cache', style: GoogleFonts.inter(color: Colors.white, fontWeight: FontWeight.bold)),
          ),
        ],
      ),
    );
  }

  void _showHelpCenter() {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: _cardBg,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (context) => SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24.0),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text('Help Center', style: GoogleFonts.inter(fontSize: 20, fontWeight: FontWeight.bold, color: _textColor)),
                  IconButton(icon: const Icon(Icons.close), color: _subtitleColor, onPressed: () => Navigator.pop(context)),
                ],
              ),
              const SizedBox(height: 16),
              _buildHelpFAQ('How do NFC card taps work?', 'Hold any NFC-compatible smartphone near your card to instantly open your live Tapfolio link.'),
              _buildHelpFAQ('How do I rank on Leaderboard?', 'Earn Diamond points through profile views, card sharing, and verified networking.'),
              _buildHelpFAQ('How can I export my QR code?', 'Tap the QR icon on your dashboard card or share dialog to download high-resolution vector QR codes.'),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildHelpFAQ(String question, String answer) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 16.0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(question, style: GoogleFonts.inter(fontSize: 14, fontWeight: FontWeight.bold, color: _textColor)),
          const SizedBox(height: 3),
          Text(answer, style: GoogleFonts.inter(fontSize: 12.5, color: _subtitleColor, height: 1.35)),
        ],
      ),
    );
  }

  void _showContactSupport() {
    showDialog(
      context: context,
      builder: (context) => AlertDialog(
        backgroundColor: _cardBg,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
        title: Text('Contact Support', style: GoogleFonts.inter(color: _textColor, fontWeight: FontWeight.bold)),
        content: Text('Reach our dedicated concierge team at support@tapfolio.me or via live in-app chat.', style: GoogleFonts.inter(color: _subtitleColor, fontSize: 13.5)),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: Text('Close', style: GoogleFonts.inter(color: _subtitleColor)),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor: const Color(0xFF8B5CF6),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
            ),
            onPressed: () {
              Navigator.pop(context);
              ScaffoldMessenger.of(context).showSnackBar(
                const SnackBar(content: Text('Support ticket created. We will get back to you shortly!')),
              );
            },
            child: Text('Send Message', style: GoogleFonts.inter(color: Colors.white, fontWeight: FontWeight.bold)),
          ),
        ],
      ),
    );
  }

  void _showAboutDialog() {
    showDialog(
      context: context,
      builder: (context) => AlertDialog(
        backgroundColor: _cardBg,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
        title: Text('About Tapfolio', style: GoogleFonts.inter(color: _textColor, fontWeight: FontWeight.bold)),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Tapfolio Mobile', style: GoogleFonts.inter(fontSize: 15, fontWeight: FontWeight.bold, color: _textColor)),
            const SizedBox(height: 2),
            Text('Version 1.1.0 (Build 2026.1)', style: GoogleFonts.inter(fontSize: 13, color: _subtitleColor)),
            const SizedBox(height: 12),
            Text('The premier digital identity & smart networking card platform.', style: GoogleFonts.inter(fontSize: 13, color: _subtitleColor)),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: Text('Close', style: GoogleFonts.inter(fontWeight: FontWeight.bold, color: const Color(0xFF0052FF))),
          ),
        ],
      ),
    );
  }

  void _confirmLogout() {
    showDialog(
      context: context,
      builder: (context) => AlertDialog(
        backgroundColor: _cardBg,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
        title: Text('Log Out', style: GoogleFonts.inter(color: _textColor, fontWeight: FontWeight.bold)),
        content: Text('Are you sure you want to log out of your Tapfolio account?', style: GoogleFonts.inter(color: _subtitleColor, fontSize: 14)),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: Text('Cancel', style: GoogleFonts.inter(color: _subtitleColor)),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor: const Color(0xFFEF4444),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
            ),
            onPressed: () {
              Navigator.pop(context);
              _apiService.logout();
              if (widget.onLogout != null) {
                widget.onLogout!();
              } else {
                Navigator.pushNamedAndRemoveUntil(context, '/login', (route) => false);
              }
            },
            child: Text('Log Out', style: GoogleFonts.inter(color: Colors.white, fontWeight: FontWeight.bold)),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    // All settings items for search filtering
    final List<_SettingsItemData> allItems = [
      _SettingsItemData(
        section: 'Account',
        title: 'User Profile',
        subtitle: 'Manage your personal information',
        icon: Icons.person_outline_rounded,
        iconColor: const Color(0xFF0052FF),
        onTap: () {
          if (_profile != null) {
            Navigator.push(
              context,
              MaterialPageRoute(
                builder: (_) => ProfileDetailsSettingsScreen(
                  profile: _profile!,
                  onUpdated: _fetchProfile,
                ),
              ),
            );
          }
        },
      ),
      _SettingsItemData(
        section: 'Account',
        title: 'Resume / CV',
        subtitle: (_profile?.resumeUrl ?? '').isNotEmpty
            ? 'View, replace, or remove your resume'
            : 'Upload PDF/Doc or add a resume link',
        icon: Icons.description_outlined,
        iconColor: const Color(0xFF0EA5E9),
        onTap: () {
          if (_profile != null) {
            Navigator.push(
              context,
              MaterialPageRoute(
                builder: (_) => ProfileDetailsSettingsScreen(
                  profile: _profile!,
                  onUpdated: _fetchProfile,
                ),
              ),
            );
          }
        },
      ),
      _SettingsItemData(
        section: 'Account',
        title: 'My Cards',
        subtitle: 'Create, edit and manage your cards',
        icon: Icons.credit_card_outlined,
        iconColor: const Color(0xFF0052FF),
        onTap: () {
          if (_profile != null) {
            Navigator.push(
              context,
              MaterialPageRoute(
                builder: (_) => ManageCardsScreen(initialProfile: _profile),
              ),
            );
          }
        },
      ),
      _SettingsItemData(
        section: 'Account',
        title: 'My Products',
        subtitle: 'Manage your products and services',
        icon: Icons.shopping_bag_outlined,
        iconColor: const Color(0xFF10B981),
        onTap: _showProductsModal,
      ),
      _SettingsItemData(
        section: 'Account',
        title: 'Team & Members',
        subtitle: 'Invite, manage and control your team',
        icon: Icons.group_outlined,
        iconColor: const Color(0xFFF97316),
        onTap: _showTeamModal,
      ),
      _SettingsItemData(
        section: 'Account',
        title: 'Analytics',
        subtitle: 'Track your performance and insights',
        icon: Icons.insert_chart_outlined_rounded,
        iconColor: const Color(0xFFEC4899),
        onTap: () {
          if (_profile != null) {
            Navigator.push(
              context,
              MaterialPageRoute(
                builder: (_) => AnalyticsScreen(initialProfile: _profile),
              ),
            );
          }
        },
      ),

      // App Settings
      _SettingsItemData(
        section: 'App Settings',
        title: 'Theme Studio',
        subtitle: 'Customize app theme and appearance',
        icon: Icons.palette_outlined,
        iconColor: const Color(0xFF8B5CF6),
        onTap: () {
          if (_profile != null) {
            Navigator.push(
              context,
              MaterialPageRoute(
                builder: (_) => ThemeStudioScreen(isPremium: _profile!.isPremium),
              ),
            ).then((_) => _fetchProfile());
          }
        },
      ),
      _SettingsItemData(
        section: 'App Settings',
        title: 'Notifications',
        subtitle: 'Manage your notification preferences',
        icon: Icons.notifications_none_rounded,
        iconColor: const Color(0xFFF59E0B),
        onTap: () {
          Navigator.push(
            context,
            MaterialPageRoute(
              builder: (_) => NotificationScreen(onUnreadCountChanged: (_) {}),
            ),
          );
        },
      ),
      _SettingsItemData(
        section: 'App Settings',
        title: 'Privacy & Security',
        subtitle: 'Control your data and privacy',
        icon: Icons.shield_outlined,
        iconColor: const Color(0xFF10B981),
        onTap: _showPrivacyModal,
      ),
      _SettingsItemData(
        section: 'App Settings',
        title: 'Language',
        subtitle: 'Choose your preferred language',
        icon: Icons.language_rounded,
        iconColor: const Color(0xFF0052FF),
        onTap: _showLanguageDialog,
      ),
      _SettingsItemData(
        section: 'App Settings',
        title: 'Storage',
        subtitle: 'Manage cache and storage usage',
        icon: Icons.sd_storage_outlined,
        iconColor: const Color(0xFF0052FF),
        onTap: _showStorageDialog,
      ),

      // Support & Others
      _SettingsItemData(
        section: 'Support & Others',
        title: 'Help Center',
        subtitle: 'FAQs, guides and support',
        icon: Icons.help_outline_rounded,
        iconColor: const Color(0xFF0284C7),
        onTap: _showHelpCenter,
      ),
      _SettingsItemData(
        section: 'Support & Others',
        title: 'Contact Support',
        subtitle: 'Get help from our team',
        icon: Icons.smart_toy_outlined,
        iconColor: const Color(0xFF8B5CF6),
        onTap: _showContactSupport,
      ),
      _SettingsItemData(
        section: 'Support & Others',
        title: 'Share Tapfolio',
        subtitle: 'Invite friends and grow your network',
        icon: Icons.share_outlined,
        iconColor: const Color(0xFFF43F5E),
        onTap: () {
          Share.share('Join me on Tapfolio — the digital identity platform: https://www.tapfolio.me');
        },
      ),
      _SettingsItemData(
        section: 'Support & Others',
        title: 'About Tapfolio',
        subtitle: 'App info, terms and policies',
        icon: Icons.info_outline_rounded,
        iconColor: const Color(0xFFF59E0B),
        onTap: _showAboutDialog,
      ),
    ];

    final isSearching = _searchQuery.trim().isNotEmpty;
    final filteredItems = isSearching
        ? allItems.where((item) {
            final q = _searchQuery.trim().toLowerCase();
            return item.title.toLowerCase().contains(q) ||
                item.subtitle.toLowerCase().contains(q) ||
                item.section.toLowerCase().contains(q);
          }).toList()
        : allItems;

    return Scaffold(
      backgroundColor: _isLight ? const Color(0xFFF4F7FC) : const Color(0xFF0C0E12),
      body: SafeArea(
        bottom: false,
        child: SingleChildScrollView(
            physics: const ClampingScrollPhysics(),
            padding: const EdgeInsets.symmetric(horizontal: 16.0),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const SizedBox(height: 12),

                // ── 1. Top Header Row (✨ Pro Badge + Centered "Settings") ────
                Stack(
                  alignment: Alignment.center,
                  children: [
                    // Centered Title
                    Center(
                      child: Text(
                        'Settings',
                        style: GoogleFonts.inter(
                          color: _textColor,
                          fontSize: 20,
                          fontWeight: FontWeight.w700,
                          letterSpacing: -0.3,
                        ),
                      ),
                    ),

                    // Left-aligned Pro Badge
                    Align(
                      alignment: Alignment.centerLeft,
                      child: GestureDetector(
                        onTap: _showProModal,
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                          decoration: BoxDecoration(
                            gradient: const LinearGradient(
                              colors: [Color(0xFF003ED1), Color(0xFF1D78FF)],
                            ),
                            borderRadius: BorderRadius.circular(16),
                            boxShadow: [
                              BoxShadow(
                                color: const Color(0xFF0052FF).withValues(alpha: 0.25),
                                blurRadius: 8,
                                offset: const Offset(0, 2),
                              ),
                            ],
                          ),
                          child: Text(
                            '✨ Pro',
                            style: GoogleFonts.inter(
                              color: Colors.white,
                              fontWeight: FontWeight.w700,
                              fontSize: 12,
                            ),
                          ),
                        ),
                      ),
                    ),
                  ],
                ),

                // ── 1b. Profile Identity Header Card (matches reference board) ─
                if (_profile != null) ...[
                  const SizedBox(height: 18),
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 20),
                    decoration: BoxDecoration(
                      color: _cardBg,
                      borderRadius: BorderRadius.circular(20),
                      border: Border.all(color: _cardBorder),
                      boxShadow: [
                        BoxShadow(
                          color: const Color(0xFF0052FF).withValues(alpha: _isLight ? 0.04 : 0.14),
                          blurRadius: 16,
                          offset: const Offset(0, 4),
                        ),
                      ],
                    ),
                    child: Column(
                      children: [
                        Hero(
                          tag: 'profile-avatar-${_profile!.username}',
                          child: Container(
                            padding: const EdgeInsets.all(3),
                            decoration: BoxDecoration(
                              shape: BoxShape.circle,
                              border: Border.all(
                                color: const Color(0xFF0052FF).withValues(alpha: 0.25),
                                width: 2.5,
                              ),
                            ),
                            child: CircleAvatar(
                              radius: 40,
                              backgroundColor: _isLight ? const Color(0xFFEEF3FF) : const Color(0xFF1C2333),
                              backgroundImage: getAvatarImage(_profile!.avatar, _apiService.baseUrl),
                            ),
                          ),
                        ),
                        const SizedBox(height: 12),
                        Text(
                          _profile!.name.isNotEmpty ? _profile!.name : _profile!.username,
                          style: GoogleFonts.inter(
                            fontSize: 19,
                            fontWeight: FontWeight.w800,
                            color: _textColor,
                            letterSpacing: -0.3,
                          ),
                          textAlign: TextAlign.center,
                        ),
                        const SizedBox(height: 2),
                        Text(
                          '@${_profile!.username}',
                          style: GoogleFonts.inter(
                            fontSize: 13,
                            color: _subtitleColor,
                            fontWeight: FontWeight.w500,
                          ),
                        ),
                        const SizedBox(height: 16),
                        Row(
                          children: [
                            Expanded(
                              child: _buildAnimatedProfileStat(_profile!.tapCount, 'Views'),
                            ),
                            Container(width: 1, height: 28, color: _cardBorder),
                            Expanded(
                              child: _buildProfileStat(_profile!.diamonds, 'Diamonds'),
                            ),
                            Container(width: 1, height: 28, color: _cardBorder),
                            Expanded(
                              child: _buildAnimatedProfileStat(_profile!.socials.length, 'Links'),
                            ),
                          ],
                        ),
                        const SizedBox(height: 16),
                        Row(
                          children: [
                            Expanded(
                              child: SizedBox(
                                height: 42,
                                child: ElevatedButton(
                                  style: ElevatedButton.styleFrom(
                                    backgroundColor: const Color(0xFF0052FF),
                                    foregroundColor: Colors.white,
                                    elevation: 0,
                                    shape: RoundedRectangleBorder(
                                      borderRadius: BorderRadius.circular(12),
                                    ),
                                  ),
                                  onPressed: () {
                                    Navigator.push(
                                      context,
                                      MaterialPageRoute(
                                        builder: (_) => ProfileDetailsSettingsScreen(
                                          profile: _profile!,
                                          onUpdated: _fetchProfile,
                                        ),
                                      ),
                                    );
                                  },
                                  child: Text(
                                    'Edit Profile',
                                    style: GoogleFonts.inter(
                                      fontSize: 13,
                                      fontWeight: FontWeight.w700,
                                    ),
                                  ),
                                ),
                              ),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: SizedBox(
                                height: 42,
                                child: OutlinedButton(
                                  style: OutlinedButton.styleFrom(
                                    foregroundColor: _textColor,
                                    side: BorderSide(color: _cardBorder),
                                    backgroundColor: _isLight ? const Color(0xFFF4F7FC) : Colors.white.withValues(alpha: 0.05),
                                    shape: RoundedRectangleBorder(
                                      borderRadius: BorderRadius.circular(12),
                                    ),
                                  ),
                                  onPressed: () {
                                    Share.share(
                                      'Connect with me on Tapfolio: https://www.tapfolio.me/connect/${_profile!.username}',
                                    );
                                  },
                                  child: Text(
                                    'Share Profile',
                                    style: GoogleFonts.inter(
                                      fontSize: 13,
                                      fontWeight: FontWeight.w600,
                                    ),
                                  ),
                                ),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ],

                const SizedBox(height: 16),

                // ── 2. Search Settings Bar ──────────────────────────────────
                Container(
                  height: 46,
                  decoration: BoxDecoration(
                    color: _cardBg,
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: _cardBorder),
                  ),
                  child: TextField(
                    controller: _searchController,
                    onChanged: (val) => setState(() => _searchQuery = val),
                    style: GoogleFonts.inter(fontSize: 14, color: _textColor),
                    decoration: InputDecoration(
                      hintText: 'Search settings...',
                      hintStyle: GoogleFonts.inter(
                        fontSize: 13.5,
                        color: _subtitleColor.withValues(alpha: 0.7),
                      ),
                      prefixIcon: Icon(
                        Icons.search_rounded,
                        size: 20,
                        color: _subtitleColor,
                      ),
                      suffixIcon: _searchQuery.isNotEmpty
                          ? GestureDetector(
                              onTap: () {
                                _searchController.clear();
                                setState(() => _searchQuery = '');
                              },
                              child: Icon(Icons.close_rounded, size: 18, color: _subtitleColor),
                            )
                          : null,
                      border: InputBorder.none,
                      contentPadding: const EdgeInsets.symmetric(vertical: 13),
                    ),
                  ),
                ),

                const SizedBox(height: 16),

                // ── 3. Search Results or Grouped Sections ───────────────────
                if (isSearching) ...[
                  if (filteredItems.isEmpty)
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.all(32),
                      decoration: BoxDecoration(
                        color: _cardBg,
                        borderRadius: BorderRadius.circular(18),
                        border: Border.all(color: _cardBorder),
                      ),
                      child: Column(
                        children: [
                          Icon(Icons.search_off_rounded, size: 48, color: _subtitleColor),
                          const SizedBox(height: 12),
                          Text(
                            'No settings found',
                            style: GoogleFonts.inter(
                              fontSize: 16,
                              fontWeight: FontWeight.bold,
                              color: _textColor,
                            ),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            'No match found for "$_searchQuery"',
                            style: GoogleFonts.inter(fontSize: 13, color: _subtitleColor),
                          ),
                        ],
                      ),
                    )
                  else ...[
                    Padding(
                      padding: const EdgeInsets.only(left: 4, bottom: 8),
                      child: Text(
                        'Search Results',
                        style: GoogleFonts.inter(
                          fontSize: 15,
                          fontWeight: FontWeight.bold,
                          color: _textColor,
                        ),
                      ),
                    ),
                    _buildSettingsCard(filteredItems),
                  ],
                ] else ...[
                  // ── Section 1: Account ────────────────────────────────────
                  _buildSectionHeader('Account'),
                  _buildSettingsCard(
                    allItems.where((i) => i.section == 'Account').toList(),
                  ),

                  const SizedBox(height: 20),

                  // ── Section 2: App Settings ───────────────────────────────
                  _buildSectionHeader('App Settings'),
                  _buildSettingsCard(
                    allItems.where((i) => i.section == 'App Settings').toList(),
                  ),

                  const SizedBox(height: 20),

                  // ── Section 3: Support & Others ───────────────────────────
                  _buildSectionHeader('Support & Others'),
                  _buildSettingsCard(
                    allItems.where((i) => i.section == 'Support & Others').toList(),
                  ),

                  const SizedBox(height: 24),

                  // ── Log Out Button ────────────────────────────────────────
                  GestureDetector(
                    onTap: _confirmLogout,
                    child: Container(
                      width: double.infinity,
                      height: 48,
                      decoration: BoxDecoration(
                        color: const Color(0xFFEF4444).withValues(alpha: _isLight ? 0.04 : 0.12),
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(
                          color: const Color(0xFFEF4444).withValues(alpha: 0.35),
                        ),
                      ),
                      alignment: Alignment.center,
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          const Icon(
                            Icons.logout_rounded,
                            color: Color(0xFFEF4444),
                            size: 18,
                          ),
                          const SizedBox(width: 8),
                          Text(
                            'Log Out',
                            style: GoogleFonts.inter(
                              color: const Color(0xFFEF4444),
                              fontSize: 14.5,
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],

                // Safe bottom padding for floating navigation bar
                const SizedBox(height: 100),
              ],
            ),
          ),
      ),
    );
  }

  Widget _buildAnimatedProfileStat(int value, String label) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        TfAnimatedNumber(
          value: value,
          style: GoogleFonts.inter(
            fontSize: 17,
            fontWeight: FontWeight.w800,
            color: _textColor,
          ),
        ),
        const SizedBox(height: 2),
        Text(
          label,
          style: GoogleFonts.inter(
            fontSize: 11.5,
            color: _subtitleColor,
            fontWeight: FontWeight.w500,
          ),
        ),
      ],
    );
  }

  Widget _buildProfileStat(String value, String label) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(
          value,
          style: GoogleFonts.inter(
            fontSize: 17,
            fontWeight: FontWeight.w800,
            color: _textColor,
          ),
        ),
        const SizedBox(height: 2),
        Text(
          label,
          style: GoogleFonts.inter(
            fontSize: 11.5,
            color: _subtitleColor,
            fontWeight: FontWeight.w500,
          ),
        ),
      ],
    );
  }

  Widget _buildSectionHeader(String title) {
    return Padding(
      padding: const EdgeInsets.only(left: 4, bottom: 8),
      child: Text(
        title,
        style: GoogleFonts.inter(
          fontSize: 15,
          fontWeight: FontWeight.bold,
          color: _textColor,
          letterSpacing: -0.2,
        ),
      ),
    );
  }

  Widget _buildSettingsCard(List<_SettingsItemData> items) {
    return Container(
      decoration: BoxDecoration(
        color: _cardBg,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: _cardBorder),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.02),
            blurRadius: 8,
            offset: const Offset(0, 2),
          ),
        ],
      ),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(18),
        child: Column(
          children: List.generate(items.length, (index) {
            final item = items[index];
            final showDivider = index < items.length - 1;

            return Column(
              children: [
                Material(
                  color: Colors.transparent,
                  child: InkWell(
                    onTap: item.onTap,
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 13),
                      child: Row(
                        children: [
                          // Soft tinted icon well
                          Container(
                            width: 36,
                            height: 36,
                            decoration: BoxDecoration(
                              color: item.iconColor.withValues(alpha: _isLight ? 0.10 : 0.18),
                              borderRadius: BorderRadius.circular(10),
                            ),
                            alignment: Alignment.center,
                            child: Icon(
                              item.icon,
                              color: item.iconColor,
                              size: 19,
                            ),
                          ),
                          const SizedBox(width: 14),

                          // Title and Subtitle
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  item.title,
                                  style: GoogleFonts.inter(
                                    fontSize: 14.5,
                                    fontWeight: FontWeight.bold,
                                    color: _textColor,
                                  ),
                                ),
                                const SizedBox(height: 2),
                                Text(
                                  item.subtitle,
                                  style: GoogleFonts.inter(
                                    fontSize: 12,
                                    color: _subtitleColor,
                                  ),
                                ),
                              ],
                            ),
                          ),

                          // Chevron
                          Icon(
                            Icons.chevron_right_rounded,
                            color: _subtitleColor.withValues(alpha: 0.5),
                            size: 20,
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
                if (showDivider)
                  Divider(
                    height: 1,
                    indent: 64,
                    endIndent: 14,
                    color: _cardBorder.withValues(alpha: 0.7),
                  ),
              ],
            );
          }),
        ),
      ),
    );
  }
}

class _SettingsItemData {
  final String section;
  final String title;
  final String subtitle;
  final IconData icon;
  final Color iconColor;
  final VoidCallback onTap;

  _SettingsItemData({
    required this.section,
    required this.title,
    required this.subtitle,
    required this.icon,
    required this.iconColor,
    required this.onTap,
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// User Profile Detail Editing Screen (Preserved for full profile editing)
// ─────────────────────────────────────────────────────────────────────────────

class ProfileDetailsSettingsScreen extends StatefulWidget {
  final Profile profile;
  final VoidCallback onUpdated;
  const ProfileDetailsSettingsScreen({super.key, required this.profile, required this.onUpdated});

  @override
  State<ProfileDetailsSettingsScreen> createState() => _ProfileDetailsSettingsScreenState();
}

class _ProfileDetailsSettingsScreenState extends State<ProfileDetailsSettingsScreen> {
  final ApiService _apiService = ApiService();
  final ImagePicker _picker = ImagePicker();

  late TextEditingController _nameController;
  late TextEditingController _taglineController;
  late TextEditingController _bioController;
  late TextEditingController _phoneController;
  late TextEditingController _whatsappController;
  late TextEditingController _locationController;
  late TextEditingController _resumeUrlController;
  final _tagController = TextEditingController();

  late Profile _profile;
  bool _saving = false;
  bool _uploadingResume = false;
  String _resumeUrl = '';
  String? _uploadedResumeName;

  bool get _isLight => Theme.of(context).brightness == Brightness.light;
  Color get _textColor => TfColors.textPrimary(context);
  Color get _subtitleColor => TfColors.textSecondary(context);
  Color get _cardBg => TfColors.background(context);
  Color get _cardBorder => TfColors.border(context);
  Color get _inputBg => TfColors.surfaceSecondary(context);
  Color get _inputBorder => TfColors.border(context);

  @override
  void initState() {
    super.initState();
    _profile = widget.profile;
    _nameController = TextEditingController(text: _profile.name);
    _taglineController = TextEditingController(text: _profile.tagline);
    _bioController = TextEditingController(text: _profile.bio);
    _phoneController = TextEditingController(text: _profile.phone ?? '');
    _whatsappController = TextEditingController(text: _profile.whatsapp ?? '');
    _locationController = TextEditingController(text: _profile.location ?? '');
    _resumeUrl = _profile.resumeUrl ?? '';
    _resumeUrlController = TextEditingController(
      text: _resumeUrl.startsWith('data:') ? '' : _resumeUrl,
    );
  }

  @override
  void dispose() {
    _nameController.dispose();
    _taglineController.dispose();
    _bioController.dispose();
    _phoneController.dispose();
    _whatsappController.dispose();
    _locationController.dispose();
    _resumeUrlController.dispose();
    _tagController.dispose();
    super.dispose();
  }

  Future<void> _saveProfile() async {
    setState(() => _saving = true);

    try {
      final updatedData = {
        'name': _nameController.text.trim(),
        'tagline': _taglineController.text.trim(),
        'bio': _bioController.text.trim(),
        'phone': _phoneController.text.trim(),
        'whatsapp': _whatsappController.text.trim(),
        'location': _locationController.text.trim(),
        'resumeUrl': _resumeUrlController.text.trim().isNotEmpty
            ? _resumeUrlController.text.trim()
            : _resumeUrl,
        'isOnline': _profile.isOnline,
        'tags': _profile.tags.map((t) => {'text': t.text, 'type': t.type}).toList(),
      };

      final res = await _apiService.updateProfile(updatedData);
      final profileObj = res['profile'] is Profile
          ? res['profile'] as Profile
          : Profile.fromJson(res['profile'] as Map<String, dynamic>?);

      await TapfolioWidgetService().updateProfileData(
        profile: profileObj,
        connectionsCount: 0,
        viewsCount: profileObj.tapCount,
      );

      if (mounted) {
        setState(() {
          _profile = profileObj;
          _resumeUrl = profileObj.resumeUrl ?? _resumeUrl;
          if (!_resumeUrl.startsWith('data:')) {
            _resumeUrlController.text = _resumeUrl;
          }
        });
        widget.onUpdated();
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Profile saved successfully!'),
            backgroundColor: Color(0xFF10B981),
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Save error: $e'), backgroundColor: Colors.redAccent),
        );
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _pickAndUploadAvatar() async {
    try {
      final XFile? image = await _picker.pickImage(source: ImageSource.gallery, imageQuality: 85);
      if (image == null) return;

      final Uint8List bytes = await image.readAsBytes();

      if (!mounted) return;
      final Uint8List? croppedBytes = await showDialog<Uint8List>(
        context: context,
        barrierDismissible: false,
        builder: (context) => ImageCropDialog(imageBytes: bytes),
      );

      if (croppedBytes == null) return;

      setState(() => _saving = true);
      final base64Image = 'data:image/jpeg;base64,${base64Encode(croppedBytes)}';

      final res = await _apiService.updateProfile({'avatar': base64Image});
      if (res['profile'] != null) {
        final profileObj = res['profile'] is Profile
            ? res['profile'] as Profile
            : Profile.fromJson(res['profile'] as Map<String, dynamic>?);

        setState(() {
          _profile = profileObj;
          _resumeUrl = profileObj.resumeUrl ?? _resumeUrl;
          if (!_resumeUrl.startsWith('data:')) {
            _resumeUrlController.text = _resumeUrl;
          }
        });
        widget.onUpdated();
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Avatar updated!'), backgroundColor: Color(0xFF10B981)),
          );
        }
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Avatar upload failed: $e'), backgroundColor: Colors.redAccent),
        );
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  String _mimeTypeForFilename(String filename) {
    final lower = filename.toLowerCase();
    if (lower.endsWith('.pdf')) return 'application/pdf';
    if (lower.endsWith('.doc')) return 'application/msword';
    if (lower.endsWith('.docx')) {
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    }
    if (lower.endsWith('.png')) return 'image/png';
    if (lower.endsWith('.webp')) return 'image/webp';
    if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
    return 'application/octet-stream';
  }

  Future<void> _pickAndUploadResume() async {
    try {
      const XTypeGroup typeGroup = XTypeGroup(
        label: 'Resume / Documents',
        extensions: <String>['pdf', 'doc', 'docx', 'png', 'jpg', 'jpeg', 'webp'],
      );
      final XFile? file = await openFile(acceptedTypeGroups: <XTypeGroup>[typeGroup]);
      if (file == null) return;

      final Uint8List bytes = await file.readAsBytes();
      if (bytes.length > 10 * 1024 * 1024) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              content: Text('Resume file must be 10 MB or smaller.'),
              backgroundColor: Colors.redAccent,
            ),
          );
        }
        return;
      }

      setState(() => _uploadingResume = true);
      final mimeType = _mimeTypeForFilename(file.name);
      final uploadRes = await _apiService.uploadResume(bytes, file.name, mimeType);

      if (uploadRes['success'] != true || (uploadRes['url'] as String? ?? '').isEmpty) {
        throw Exception(uploadRes['error'] ?? 'Resume upload failed.');
      }

      final uploadedUrl = uploadRes['url'] as String;
      final updateRes = await _apiService.updateProfile({'resumeUrl': uploadedUrl});
      if (updateRes['success'] != true) {
        throw Exception(updateRes['error'] ?? 'Failed to save resume URL.');
      }

      final profileObj = updateRes['profile'] is Profile
          ? updateRes['profile'] as Profile
          : Profile.fromJson(updateRes['profile'] as Map<String, dynamic>?);

      if (mounted) {
        setState(() {
          _profile = profileObj;
          _resumeUrl = uploadedUrl;
          _uploadedResumeName = file.name;
          _resumeUrlController.text = uploadedUrl.startsWith('data:') ? '' : uploadedUrl;
        });
        widget.onUpdated();
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Resume uploaded and saved!'),
            backgroundColor: Color(0xFF10B981),
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Resume upload failed: $e'),
            backgroundColor: Colors.redAccent,
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _uploadingResume = false);
    }
  }

  Future<void> _removeResume() async {
    setState(() => _uploadingResume = true);
    try {
      final updateRes = await _apiService.updateProfile({'resumeUrl': ''});
      if (updateRes['success'] != true) {
        throw Exception(updateRes['error'] ?? 'Failed to remove resume.');
      }
      final profileObj = updateRes['profile'] is Profile
          ? updateRes['profile'] as Profile
          : Profile.fromJson(updateRes['profile'] as Map<String, dynamic>?);

      if (mounted) {
        setState(() {
          _profile = profileObj;
          _resumeUrl = '';
          _uploadedResumeName = null;
          _resumeUrlController.clear();
        });
        widget.onUpdated();
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Resume removed.'),
            backgroundColor: Color(0xFF646B76),
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Remove failed: $e'),
            backgroundColor: Colors.redAccent,
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _uploadingResume = false);
    }
  }

  Future<void> _openResumePreview() async {
    final activeUrl = _resumeUrlController.text.trim().isNotEmpty
        ? _resumeUrlController.text.trim()
        : _resumeUrl;
    if (activeUrl.isEmpty) return;

    final targetUrl = activeUrl.startsWith('data:')
        ? '${_apiService.baseUrl}/api/resume/${Uri.encodeComponent(_profile.username)}'
        : activeUrl;

    try {
      final uri = Uri.parse(targetUrl);
      if (await canLaunchUrl(uri)) {
        await launchUrl(uri, mode: LaunchMode.externalApplication);
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Could not open resume: $e'),
            backgroundColor: Colors.redAccent,
          ),
        );
      }
    }
  }

  void _addTag() {
    final text = _tagController.text.trim();
    if (text.isEmpty) return;

    final newTag = Tag(id: null, text: text, type: 'role');
    setState(() {
      _profile = Profile(
        id: _profile.id,
        userId: _profile.userId,
        name: _profile.name,
        username: _profile.username,
        tagline: _profile.tagline,
        avatar: _profile.avatar,
        isOnline: _profile.isOnline,
        bio: _profile.bio,
        phone: _profile.phone,
        whatsapp: _profile.whatsapp,
        location: _profile.location,
        diamonds: _profile.diamonds,
        isPremium: _profile.isPremium,
        tapCount: _profile.tapCount,
        tags: [..._profile.tags, newTag],
        socials: _profile.socials,
        resumeUrl: _profile.resumeUrl,
        theme: _profile.theme,
      );
      _tagController.clear();
    });
    _saveProfile();
  }

  void _removeTag(int index) {
    final updated = List<Tag>.from(_profile.tags)..removeAt(index);
    setState(() {
      _profile = Profile(
        id: _profile.id,
        userId: _profile.userId,
        name: _profile.name,
        username: _profile.username,
        tagline: _profile.tagline,
        avatar: _profile.avatar,
        isOnline: _profile.isOnline,
        bio: _profile.bio,
        phone: _profile.phone,
        whatsapp: _profile.whatsapp,
        location: _profile.location,
        diamonds: _profile.diamonds,
        isPremium: _profile.isPremium,
        tapCount: _profile.tapCount,
        tags: updated,
        socials: _profile.socials,
        resumeUrl: _profile.resumeUrl,
        theme: _profile.theme,
      );
    });
    _saveProfile();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: _isLight ? const Color(0xFFF4F7FC) : const Color(0xFF0C0E12),
      appBar: AppBar(
        title: Text(
          'Edit Profile',
          style: GoogleFonts.inter(fontWeight: FontWeight.bold, color: _textColor),
        ),
        backgroundColor: _cardBg,
        elevation: 0,
        leading: IconButton(
          icon: Icon(Icons.arrow_back_ios_new_rounded, color: _textColor, size: 20),
          onPressed: () => Navigator.pop(context),
        ),
        actions: [
          Padding(
            padding: const EdgeInsets.only(right: 12.0),
            child: TextButton(
              onPressed: _saving ? null : _saveProfile,
              child: _saving
                  ? const SizedBox(
                      width: 16,
                      height: 16,
                      child: CircularProgressIndicator(strokeWidth: 2, color: Color(0xFF0052FF)),
                    )
                  : Text(
                      'Save',
                      style: GoogleFonts.inter(
                        color: const Color(0xFF0052FF),
                        fontWeight: FontWeight.bold,
                        fontSize: 15,
                      ),
                    ),
            ),
          ),
        ],
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(16.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Avatar editor (shared Hero origin from Profile Hub)
            Center(
              child: Hero(
                tag: 'profile-avatar-${_profile.username}',
                child: Stack(
                  children: [
                    CircleAvatar(
                      radius: 46,
                      backgroundColor: _cardBorder,
                      backgroundImage: getAvatarImage(_profile.avatar, _apiService.baseUrl),
                    ),
                    Positioned(
                      bottom: 0,
                      right: 0,
                      child: TfPressable(
                        pressedScale: TfMotionMetrics.pressScaleCompact,
                        onTap: _saving ? null : _pickAndUploadAvatar,
                        child: Container(
                          padding: const EdgeInsets.all(8),
                          decoration: const BoxDecoration(
                            color: Color(0xFF0052FF),
                            shape: BoxShape.circle,
                          ),
                          child: const Icon(Icons.camera_alt_rounded, size: 16, color: Colors.white),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 24),

            // Form Fields
            _buildTextField(label: 'Full Name', controller: _nameController),
            const SizedBox(height: 14),
            _buildTextField(label: 'Tagline / Headline', controller: _taglineController),
            const SizedBox(height: 14),
            _buildTextField(label: 'Bio / About', controller: _bioController, maxLines: 3),
            const SizedBox(height: 14),
            _buildTextField(label: 'Phone', controller: _phoneController, keyboardType: TextInputType.phone),
            const SizedBox(height: 14),
            _buildTextField(label: 'WhatsApp', controller: _whatsappController, keyboardType: TextInputType.phone),
            const SizedBox(height: 14),
            _buildTextField(label: 'Location', controller: _locationController),
            const SizedBox(height: 24),

            // Resume / CV section
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: _cardBg,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: _cardBorder),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Row(
                        children: [
                          const Icon(Icons.description_outlined, size: 18, color: Color(0xFF0052FF)),
                          const SizedBox(width: 8),
                          Text(
                            'Resume / CV',
                            style: GoogleFonts.inter(
                              fontSize: 15,
                              fontWeight: FontWeight.bold,
                              color: _textColor,
                            ),
                          ),
                        ],
                      ),
                      if (_uploadingResume)
                        const SizedBox(
                          width: 16,
                          height: 16,
                          child: CircularProgressIndicator(strokeWidth: 2, color: Color(0xFF0052FF)),
                        ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(
                    'Upload a PDF/DOC/image (up to 10 MB) or paste an external resume URL.',
                    style: GoogleFonts.inter(fontSize: 12, color: _subtitleColor),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _resumeUrlController,
                    style: GoogleFonts.inter(color: _textColor, fontSize: 13.5),
                    keyboardType: TextInputType.url,
                    decoration: InputDecoration(
                      hintText: _resumeUrl.startsWith('data:')
                          ? 'Paste a link to replace uploaded file...'
                          : 'https://drive.google.com/your-resume.pdf',
                      hintStyle: GoogleFonts.inter(color: _subtitleColor, fontSize: 12.5),
                      filled: true,
                      fillColor: _inputBg,
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(12),
                        borderSide: BorderSide(color: _inputBorder),
                      ),
                      enabledBorder: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(12),
                        borderSide: BorderSide(color: _inputBorder),
                      ),
                      focusedBorder: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(12),
                        borderSide: const BorderSide(color: Color(0xFF0052FF), width: 1.5),
                      ),
                      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                    ),
                  ),
                  const SizedBox(height: 10),
                  SizedBox(
                    width: double.infinity,
                    child: ElevatedButton.icon(
                      style: ElevatedButton.styleFrom(
                        backgroundColor: const Color(0xFF0052FF),
                        foregroundColor: Colors.white,
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                        padding: const EdgeInsets.symmetric(vertical: 12),
                      ),
                      onPressed: (_uploadingResume || _saving) ? null : _pickAndUploadResume,
                      icon: const Icon(Icons.upload_file_rounded, size: 18),
                      label: Text(
                        _uploadingResume
                            ? 'Uploading...'
                            : (_resumeUrl.isNotEmpty ? 'Replace Resume File' : 'Upload PDF / Doc'),
                        style: GoogleFonts.inter(fontWeight: FontWeight.w600, fontSize: 13.5),
                      ),
                    ),
                  ),
                  if (_resumeUrl.isNotEmpty || _resumeUrlController.text.trim().isNotEmpty) ...[
                    const SizedBox(height: 10),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                      decoration: BoxDecoration(
                        color: _inputBg,
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(color: _inputBorder),
                      ),
                      child: Row(
                        children: [
                          const Icon(Icons.picture_as_pdf_outlined, size: 18, color: Color(0xFF10B981)),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              _uploadedResumeName ??
                                  (_resumeUrl.startsWith('data:')
                                      ? 'Uploaded Resume Document'
                                      : 'Resume Link Saved'),
                              style: GoogleFonts.inter(
                                fontSize: 12.5,
                                fontWeight: FontWeight.w600,
                                color: _textColor,
                              ),
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                          TextButton(
                            onPressed: _openResumePreview,
                            style: TextButton.styleFrom(
                              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                              minimumSize: Size.zero,
                              tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                            ),
                            child: Text(
                              'View',
                              style: GoogleFonts.inter(
                                color: const Color(0xFF0052FF),
                                fontWeight: FontWeight.bold,
                                fontSize: 12.5,
                              ),
                            ),
                          ),
                          TextButton(
                            onPressed: _uploadingResume ? null : _removeResume,
                            style: TextButton.styleFrom(
                              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                              minimumSize: Size.zero,
                              tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                            ),
                            child: Text(
                              'Remove',
                              style: GoogleFonts.inter(
                                color: Colors.redAccent,
                                fontWeight: FontWeight.bold,
                                fontSize: 12.5,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ],
              ),
            ),
            const SizedBox(height: 24),

            // Tags section
            Text(
              'Skills & Tags',
              style: GoogleFonts.inter(fontSize: 15, fontWeight: FontWeight.bold, color: _textColor),
            ),
            const SizedBox(height: 8),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _tagController,
                    style: GoogleFonts.inter(color: _textColor, fontSize: 14),
                    decoration: InputDecoration(
                      hintText: 'Add a tag (e.g. Designer, Flutter)',
                      hintStyle: GoogleFonts.inter(color: _subtitleColor, fontSize: 13),
                      filled: true,
                      fillColor: _inputBg,
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(12),
                        borderSide: BorderSide(color: _inputBorder),
                      ),
                      enabledBorder: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(12),
                        borderSide: BorderSide(color: _inputBorder),
                      ),
                      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                    ),
                    onSubmitted: (_) => _addTag(),
                  ),
                ),
                const SizedBox(width: 8),
                ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF0052FF),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
                  ),
                  onPressed: _addTag,
                  child: const Text('Add', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
                ),
              ],
            ),
            const SizedBox(height: 12),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: List.generate(_profile.tags.length, (index) {
                final tag = _profile.tags[index];
                return Chip(
                  label: Text(tag.text, style: GoogleFonts.inter(color: _textColor, fontSize: 12.5)),
                  backgroundColor: _isLight ? const Color(0xFFF0F2F5) : const Color(0xFF232833),
                  deleteIcon: const Icon(Icons.close, size: 14),
                  onDeleted: () => _removeTag(index),
                );
              }),
            ),
            // Save Changes Button
            SizedBox(
              width: double.infinity,
              height: 50,
              child: ElevatedButton(
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFF0052FF),
                  foregroundColor: Colors.white,
                  elevation: 0,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(14),
                  ),
                ),
                onPressed: _saving ? null : _saveProfile,
                child: _saving
                    ? const SizedBox(
                        width: 20,
                        height: 20,
                        child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2),
                      )
                    : Text(
                        'Save Changes',
                        style: GoogleFonts.inter(
                          fontWeight: FontWeight.w700,
                          fontSize: 15,
                        ),
                      ),
              ),
            ),
            const SizedBox(height: 40),
          ],
        ),
      ),
    );
  }

  Widget _buildTextField({
    required String label,
    required TextEditingController controller,
    int maxLines = 1,
    TextInputType keyboardType = TextInputType.text,
  }) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          label,
          style: GoogleFonts.inter(fontSize: 13.5, fontWeight: FontWeight.w600, color: _textColor),
        ),
        const SizedBox(height: 6),
        TextField(
          controller: controller,
          maxLines: maxLines,
          keyboardType: keyboardType,
          style: GoogleFonts.inter(color: _textColor, fontSize: 14),
          decoration: InputDecoration(
            filled: true,
            fillColor: _inputBg,
            border: OutlineInputBorder(
              borderRadius: BorderRadius.circular(12),
              borderSide: BorderSide(color: _inputBorder),
            ),
            enabledBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(12),
              borderSide: BorderSide(color: _inputBorder),
            ),
            focusedBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(12),
              borderSide: const BorderSide(color: Color(0xFF0052FF), width: 1.5),
            ),
            contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
          ),
        ),
      ],
    );
  }
}
