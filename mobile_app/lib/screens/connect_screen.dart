import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import '../core/design_system/design_system.dart';
import '../core/motion/app_motion.dart';
import '../core/utils/image_helper.dart';
import '../models/tag.dart';
import '../services/api_service.dart';

/// ConnectScreen matching the Tapfolio All-Screens design board:
/// centered avatar, "Connect with <Name>", crisp dual CTAs, and clean tags.
class ConnectScreen extends StatefulWidget {
  final String username;

  const ConnectScreen({super.key, required this.username});

  @override
  State<ConnectScreen> createState() => _ConnectScreenState();
}

class _ConnectScreenState extends State<ConnectScreen> {
  final ApiService _api = ApiService();

  bool _loading = true;
  bool _sending = false;
  bool _success = false;
  Map<String, dynamic>? _profileData;
  String? _connectionStatus;
  String? _error;

  @override
  void initState() {
    super.initState();
    _loadProfile();
  }

  Future<void> _loadProfile() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    final result = await _api.lookupUser(widget.username);
    if (!mounted) return;
    if (result == null) {
      setState(() {
        _loading = false;
        _error = 'User not found.';
      });
      return;
    }
    setState(() {
      _profileData = result['profile'];
      _connectionStatus = result['connectionStatus'];
      _loading = false;
    });
  }

  Future<void> _sendRequest() async {
    setState(() {
      _sending = true;
      _error = null;
    });
    final result = await _api.sendConnectionRequest(widget.username, via: 'nfc');
    if (!mounted) return;
    if (result['success'] == true) {
      setState(() {
        _sending = false;
        _success = true;
        _connectionStatus = 'pending';
      });
    } else {
      final status = result['status'] as String?;
      if (status != null) {
        setState(() {
          _sending = false;
          _connectionStatus = status;
        });
      } else {
        setState(() {
          _sending = false;
          _error = result['error'] ?? 'Failed to send request.';
        });
      }
    }
  }

  Future<void> _openProfile() async {
    final uri = Uri.parse('${_api.baseUrl}/connect/${widget.username}');
    try {
      await launchUrl(uri, mode: LaunchMode.inAppBrowserView);
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    final bg = TfColors.background(context);
    final textPrimary = TfColors.textPrimary(context);

    return Scaffold(
      backgroundColor: bg,
      appBar: AppBar(
        backgroundColor: bg,
        elevation: 0,
        leading: IconButton(
          icon: Icon(Icons.arrow_back_ios_new_rounded, color: textPrimary, size: 19),
          onPressed: () => Navigator.of(context).pop(),
        ),
        title: Text('Connect', style: TfTypography.titleMd(textPrimary)),
      ),
      body: _loading
          ? const Center(
              child: CircularProgressIndicator(strokeWidth: 2, color: TfColors.primary),
            )
          : _error != null && _profileData == null
              ? TfErrorState(message: _error!, onRetry: _loadProfile)
              : _buildContent(context),
    );
  }

  Widget _buildContent(BuildContext context) {
    final profile = _profileData!;
    final name = profile['name'] as String? ?? widget.username;
    final tagline = profile['tagline'] as String? ?? '';
    final location = profile['location'] as String? ?? '';
    final avatar = profile['avatar'] as String? ?? '';
    final bio = profile['bio'] as String? ?? '';
    final tags = (profile['tags'] as List? ?? []).map((t) => Tag.fromJson(t)).toList();

    return SingleChildScrollView(
      physics: const ClampingScrollPhysics(),
      padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 20),
      child: TfFadeSlide(
        child: Column(
          children: [
            const SizedBox(height: 16),
            TfNfcRipple(
              color: TfColors.primary,
              maxRadius: 70,
              trigger: _success,
              child: Container(
                padding: const EdgeInsets.all(3),
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  border: Border.all(
                    color: TfColors.primary.withValues(alpha: 0.3),
                    width: 2,
                  ),
                ),
                child: TfAvatar(
                  image: getAvatarImage(avatar, _api.baseUrl),
                  fallbackInitial: name,
                  size: 96,
                ),
              ),
            ),
            const SizedBox(height: 20),
            Text(
              'Connect with\n$name',
              textAlign: TextAlign.center,
              style: TfTypography.display(TfColors.textPrimary(context)).copyWith(
                fontSize: 24,
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: 8),
            Text(
              tagline.isNotEmpty ? tagline : "Let's build something together.",
              textAlign: TextAlign.center,
              style: TfTypography.body(TfColors.textSecondary(context)),
            ),
            if (location.isNotEmpty) ...[
              const SizedBox(height: 6),
              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Icon(Icons.location_on_outlined,
                      size: 14, color: TfColors.textSecondary(context)),
                  const SizedBox(width: 4),
                  Text(location, style: TfTypography.caption(TfColors.textSecondary(context))),
                ],
              ),
            ],

            if (tags.isNotEmpty) ...[
              const SizedBox(height: 16),
              Wrap(
                alignment: WrapAlignment.center,
                spacing: 6,
                runSpacing: 6,
                children: tags
                    .map(
                      (t) => Container(
                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                        decoration: BoxDecoration(
                          color: TfColors.primarySubtle(context),
                          borderRadius: TfRadius.pillAll,
                        ),
                        child: Text(
                          t.text,
                          style: TfTypography.micro(TfColors.primary).copyWith(
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                    )
                    .toList(),
              ),
            ],

            if (bio.isNotEmpty) ...[
              const SizedBox(height: 22),
              TfElevatedCard(
                padding: const EdgeInsets.all(16),
                child: Text(
                  bio,
                  textAlign: TextAlign.center,
                  style: TfTypography.body(TfColors.textSecondary(context)),
                ),
              ),
            ],

            const SizedBox(height: 28),
            _buildActions(context),

            if (_error != null) ...[
              const SizedBox(height: 12),
              Text(_error!, style: TfTypography.caption(TfColors.error)),
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildActions(BuildContext context) {
    if (_success || _connectionStatus == 'pending') {
      return Column(
        children: [
          if (_success) ...[
            const TfSuccessCheck(size: 52, color: TfColors.successDot),
            const SizedBox(height: 12),
          ],
          const TfStatusBadge(label: 'Request Pending', tone: TfStatusTone.warning),
        ],
      );
    }
    if (_connectionStatus == 'accepted') {
      return const TfStatusBadge(label: 'Connected', tone: TfStatusTone.success);
    }
    if (_connectionStatus == 'blocked') {
      return const TfStatusBadge(label: 'Blocked', tone: TfStatusTone.error);
    }

    return Row(
      children: [
        Expanded(
          child: TfButton.primary(
            label: _sending ? 'Sending...' : 'Connect',
            loading: _sending,
            onPressed: _sending ? null : _sendRequest,
          ),
        ),
        const SizedBox(width: 10),
        Expanded(
          child: TfButton.secondary(
            label: 'View Profile',
            expand: true,
            onPressed: _openProfile,
          ),
        ),
      ],
    );
  }
}
