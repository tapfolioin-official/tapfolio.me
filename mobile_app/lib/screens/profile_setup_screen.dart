import 'dart:convert';
import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:image_picker/image_picker.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../core/design_system/design_system.dart';
import '../core/motion/app_motion.dart';
import '../core/utils/image_helper.dart';
import '../models/card_item.dart';
import '../models/user.dart';
import '../services/api_service.dart';
import '../widgets/image_crop_dialog.dart';

/// Mandatory first-time setup flow shown ONLY after email OTP verification
/// (or when a returning user has `User.profileReady == false` on the backend).
///
/// Stages:
/// 1. About you (full name, optional photo, headline, optional location)
/// 2. Your professional identity (role, optional company, optional bio)
/// 3. Your digital card (display name, title, visibility — reuses `/api/cards`)
/// 4. You're ready (`Go to Dashboard`)
class ProfileSetupScreen extends StatefulWidget {
  final VoidCallback onSetupComplete;
  final VoidCallback? onLogout;

  /// Optional test hook allowing deterministic widget tests without live API.
  @visibleForTesting
  final Future<User?> Function()? loadUserOverride;
  @visibleForTesting
  final Future<Map<String, dynamic>> Function(Map<String, dynamic> payload)?
      saveOnboardingOverride;
  @visibleForTesting
  final Future<CardItem?> Function({
    required String title,
    required String designation,
    required String bio,
    required List<String> skills,
  })? ensureCardOverride;

  const ProfileSetupScreen({
    super.key,
    required this.onSetupComplete,
    this.onLogout,
    @visibleForTesting this.loadUserOverride,
    @visibleForTesting this.saveOnboardingOverride,
    @visibleForTesting this.ensureCardOverride,
  });

  @override
  State<ProfileSetupScreen> createState() => _ProfileSetupScreenState();
}

class _ProfileSetupScreenState extends State<ProfileSetupScreen> {
  static const Color _deepNavy = Color(0xFF07122B);
  static const Color _errorRed = Color(0xFFDC2626);
  static const Color _successGreen = Color(0xFF0D7A54);

  static const List<String> _roleExamples = [
    'Founder',
    'Full-Stack Developer',
    'UI/UX Designer',
    'Student',
    'Entrepreneur',
  ];

  final ApiService _api = ApiService();
  final ImagePicker _picker = ImagePicker();

  final _nameCtrl = TextEditingController();
  final _headlineCtrl = TextEditingController();
  final _locationCtrl = TextEditingController();
  final _roleCtrl = TextEditingController();
  final _companyCtrl = TextEditingController();
  final _bioCtrl = TextEditingController();
  final _cardNameCtrl = TextEditingController();
  final _cardTitleCtrl = TextEditingController();

  int _step = 0; // 0: About you, 1: Identity, 2: Digital card, 3: Ready
  int? _userId;
  bool _loading = true;
  bool _saving = false;
  bool _isPublic = true;
  String? _avatarDataOrUrl;
  String? _error;
  bool _completedCalled = false;

  @override
  void initState() {
    super.initState();
    _hydrateExistingData();
  }

  @override
  void dispose() {
    _nameCtrl.dispose();
    _headlineCtrl.dispose();
    _locationCtrl.dispose();
    _roleCtrl.dispose();
    _companyCtrl.dispose();
    _bioCtrl.dispose();
    _cardNameCtrl.dispose();
    _cardTitleCtrl.dispose();
    super.dispose();
  }

  String _stepPrefKey(int userId) => 'onboarding_step_user_$userId';

  Future<void> _hydrateExistingData() async {
    try {
      final user = widget.loadUserOverride != null
          ? await widget.loadUserOverride!()
          : await _api.getMe();

      if (!mounted) return;
      if (user != null) {
        _userId = user.id;
        final p = user.profile;
        _nameCtrl.text = (p?.name.isNotEmpty == true ? p!.name : user.name).trim();
        if (p != null) {
          if (p.tagline.isNotEmpty && p.tagline != "Let's connect!") {
            _headlineCtrl.text = p.tagline;
          }
          if (p.location != null && p.location!.isNotEmpty) {
            _locationCtrl.text = p.location!;
          }
          if (p.bio.isNotEmpty && p.bio != 'I design meaningful experiences.') {
            _bioCtrl.text = p.bio;
          }
          if (p.avatar.isNotEmpty && p.avatar != '/profile_avatar.png') {
            _avatarDataOrUrl = p.avatar;
          }
          _isPublic = p.isOnline;
          final roleTag = p.tags.where((t) => t.type == 'role').map((t) => t.text).toList();
          if (roleTag.isNotEmpty) {
            _roleCtrl.text = roleTag.first;
          }
        }
        _cardNameCtrl.text = _nameCtrl.text;
        _cardTitleCtrl.text = _headlineCtrl.text;

        // Restore saved resume step for this user
        try {
          final prefs = await SharedPreferences.getInstance();
          final savedStep = prefs.getInt(_stepPrefKey(user.id)) ?? 0;
          if (savedStep >= 0 && savedStep <= 2) {
            _step = savedStep;
          }
        } catch (_) {}
      }
    } catch (e) {
      debugPrint('[PROFILE-SETUP] Hydrate error: ${e.runtimeType}');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _persistStepLocally(int step) async {
    if (_userId == null) return;
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setInt(_stepPrefKey(_userId!), step);
    } catch (_) {}
  }

  Future<void> _clearStepLocally() async {
    if (_userId == null) return;
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.remove(_stepPrefKey(_userId!));
    } catch (_) {}
  }

  Future<Map<String, dynamic>> _sendOnboarding(Map<String, dynamic> payload) {
    if (widget.saveOnboardingOverride != null) {
      return widget.saveOnboardingOverride!(payload);
    }
    return _api.submitOnboarding(payload);
  }

  Future<void> _pickAvatar() async {
    try {
      final XFile? image = await _picker.pickImage(
        source: ImageSource.gallery,
        imageQuality: 85,
      );
      if (image == null) return;
      final Uint8List bytes = await image.readAsBytes();
      if (!mounted) return;
      final Uint8List? cropped = await showDialog<Uint8List>(
        context: context,
        barrierDismissible: false,
        builder: (_) => ImageCropDialog(imageBytes: bytes),
      );
      if (cropped == null || !mounted) return;
      setState(() {
        _avatarDataOrUrl = 'data:image/jpeg;base64,${base64Encode(cropped)}';
      });
    } catch (e) {
      if (mounted) {
        setState(() => _error = 'Could not load image. Please try another photo.');
      }
    }
  }

  Future<void> _submitStep1() async {
    if (_saving) return;
    final name = _nameCtrl.text.trim();
    final headline = _headlineCtrl.text.trim();

    if (name.runes.length < 2) {
      setState(() => _error = 'Please enter your full name.');
      return;
    }
    if (headline.isEmpty) {
      setState(() => _error = 'Please enter a short headline or designation.');
      return;
    }

    setState(() {
      _saving = true;
      _error = null;
    });

    try {
      final payload = <String, dynamic>{
        'name': name,
        'tagline': headline,
        'location': _locationCtrl.text.trim(),
        'completeOnboarding': false,
        if (_avatarDataOrUrl != null) 'avatar': _avatarDataOrUrl,
      };
      final res = await _sendOnboarding(payload);
      if (!mounted) return;

      if (res['success'] != true) {
        setState(() {
          _saving = false;
          _error = res['error']?.toString() ?? 'Could not save details. Please try again.';
        });
        return;
      }

      if (_cardNameCtrl.text.trim().isEmpty) _cardNameCtrl.text = name;
      if (_cardTitleCtrl.text.trim().isEmpty) _cardTitleCtrl.text = headline;
      await _persistStepLocally(1);

      if (mounted) {
        setState(() {
          _saving = false;
          _step = 1;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _saving = false;
          _error = "Couldn't connect. Your entries are saved here—please retry.";
        });
      }
    }
  }

  Future<void> _submitStep2() async {
    if (_saving) return;
    final role = _roleCtrl.text.trim();
    if (role.isEmpty) {
      setState(() => _error = 'Please enter your current role.');
      return;
    }

    setState(() {
      _saving = true;
      _error = null;
    });

    final company = _companyCtrl.text.trim();
    final rawBio = _bioCtrl.text.trim();
    final combinedTagline = company.isNotEmpty
        ? '$role at $company'
        : (_headlineCtrl.text.trim().isNotEmpty ? _headlineCtrl.text.trim() : role);

    try {
      final res = await _sendOnboarding({
        'role': role,
        'tagline': combinedTagline,
        'bio': rawBio,
        'completeOnboarding': false,
      });
      if (!mounted) return;

      if (res['success'] != true) {
        setState(() {
          _saving = false;
          _error = res['error']?.toString() ?? 'Could not save identity. Please try again.';
        });
        return;
      }

      _cardTitleCtrl.text = combinedTagline;
      await _persistStepLocally(2);

      if (mounted) {
        setState(() {
          _saving = false;
          _step = 2;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _saving = false;
          _error = "Couldn't connect. Please try again.";
        });
      }
    }
  }

  Future<void> _submitStep3AndComplete() async {
    if (_saving) return;
    final cardName = _cardNameCtrl.text.trim();
    final cardTitle = _cardTitleCtrl.text.trim();

    if (cardName.isEmpty) {
      setState(() => _error = 'Please enter a display name for your card.');
      return;
    }
    if (cardTitle.isEmpty) {
      setState(() => _error = 'Please enter a title for your card.');
      return;
    }

    setState(() {
      _saving = true;
      _error = null;
    });

    final role = _roleCtrl.text.trim();
    final bio = _bioCtrl.text.trim();

    try {
      // 1. Initialize or update the first digital card idempotently (no duplicates)
      if (widget.ensureCardOverride != null) {
        await widget.ensureCardOverride!(
          title: 'Personal Card',
          designation: cardTitle,
          bio: bio,
          skills: role.isNotEmpty ? [role] : const [],
        );
      } else {
        final cardsRes = await _api.getCards(forceRefresh: true);
        final existingCards = (cardsRes['cards'] as List<CardItem>?) ?? const [];
        if (existingCards.isEmpty) {
          final createRes = await _api.createCard(
            title: 'Personal Card',
            designation: cardTitle,
            bio: bio,
            skills: role.isNotEmpty ? [role] : const [],
            themeColor: '0xFF0052FF',
          );
          if (createRes['success'] != true) {
            throw Exception(createRes['error'] ?? 'Could not create card.');
          }
        } else {
          final primary = existingCards.firstWhere(
            (c) => c.isActive || c.isDefault,
            orElse: () => existingCards.first,
          );
          await _api.updateCard(
            id: primary.id,
            title: primary.title.isNotEmpty ? primary.title : 'Personal Card',
            designation: cardTitle,
            bio: bio,
            skills: role.isNotEmpty ? [role] : primary.skills,
          );
        }
      }

      // 2. Persist final profile state AND mark backend `User.profileReady = true`
      final doneRes = await _sendOnboarding({
        'name': cardName,
        'tagline': cardTitle,
        'location': _locationCtrl.text.trim(),
        'role': role,
        'bio': bio,
        'isOnline': _isPublic,
        'completeOnboarding': true,
      });

      if (!mounted) return;
      if (doneRes['success'] != true) {
        setState(() {
          _saving = false;
          _error = doneRes['error']?.toString() ?? 'Could not finish setup. Please try again.';
        });
        return;
      }

      await _clearStepLocally();
      TfHaptics.success();

      if (mounted) {
        setState(() {
          _saving = false;
          _step = 3;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _saving = false;
          _error = "Couldn't finish setup right now. Please check your connection and retry.";
        });
      }
    }
  }

  void _finishToDashboard() {
    if (_completedCalled) return;
    _completedCalled = true;
    widget.onSetupComplete();
  }

  @override
  Widget build(BuildContext context) {
    final isLight = TfColors.isLight(context);
    final bg = isLight ? Colors.white : const Color(0xFF0C0E12);
    final textPrimary = isLight ? _deepNavy : TfColors.textPrimaryDark;
    final textSecondary = TfColors.textSecondary(context);

    return Scaffold(
      backgroundColor: bg,
      appBar: AppBar(
        backgroundColor: bg,
        elevation: 0,
        automaticallyImplyLeading: false,
        centerTitle: true,
        leading: (_step > 0 && _step < 3)
            ? IconButton(
                tooltip: 'Back',
                icon: Icon(Icons.arrow_back_ios_new_rounded, color: textPrimary, size: 19),
                onPressed: _saving ? null : () => setState(() {
                  _error = null;
                  _step -= 1;
                }),
              )
            : null,
        title: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Image.asset(
              'assets/logo.png',
              width: 24,
              height: 24,
              fit: BoxFit.contain,
              errorBuilder: (_, _, _) => const SizedBox.shrink(),
            ),
            const SizedBox(width: 7),
            Text(
              'Tapfolio',
              style: GoogleFonts.inter(
                fontSize: 16.5,
                fontWeight: FontWeight.w700,
                color: textPrimary,
                letterSpacing: -0.35,
              ),
            ),
          ],
        ),
        actions: [
          if (_step < 3)
            Padding(
              padding: const EdgeInsets.only(right: 16),
              child: Center(
                child: Text(
                  '${_step + 1} of 3',
                  style: GoogleFonts.inter(
                    fontSize: 12.5,
                    fontWeight: FontWeight.w600,
                    color: textSecondary,
                  ),
                ),
              ),
            ),
        ],
        bottom: _step < 3
            ? PreferredSize(
                preferredSize: const Size.fromHeight(3),
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 24),
                  child: ClipRRect(
                    borderRadius: TfRadius.pillAll,
                    child: SizedBox(
                      height: 3,
                      child: Stack(
                        children: [
                          ColoredBox(
                            color: TfColors.surfaceTertiary(context),
                            child: const SizedBox.expand(),
                          ),
                          AnimatedFractionallySizedBox(
                            duration: TfMotionConfig.resolve(context, TfMotionDurations.standard),
                            curve: TfMotionCurves.enter,
                            widthFactor: (_step + 1) / 3,
                            alignment: Alignment.centerLeft,
                            child: const ColoredBox(color: TfColors.primary),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              )
            : null,
      ),
      body: SafeArea(
        child: _loading
            ? const Center(
                child: CircularProgressIndicator(
                  strokeWidth: 2,
                  color: TfColors.primary,
                ),
              )
            : AnimatedSwitcher(
                duration: TfMotionConfig.resolve(context, TfMotionDurations.standard),
                switchInCurve: TfMotionCurves.enter,
                switchOutCurve: TfMotionCurves.exit,
                child: _step == 3
                    ? _buildCompletionStep(context, textPrimary, textSecondary)
                    : SingleChildScrollView(
                        key: ValueKey('setup-step-$_step'),
                        physics: const ClampingScrollPhysics(),
                        keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
                        padding: const EdgeInsets.fromLTRB(24, 24, 24, 32),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            if (_step == 0) _buildStep1(context, textPrimary, textSecondary),
                            if (_step == 1) _buildStep2(context, textPrimary, textSecondary),
                            if (_step == 2) _buildStep3(context, textPrimary, textSecondary),
                            if (_error != null) ...[
                              const SizedBox(height: 14),
                              Semantics(
                                liveRegion: true,
                                child: Row(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    const Icon(Icons.error_rounded, size: 16, color: _errorRed),
                                    const SizedBox(width: 6),
                                    Expanded(
                                      child: Text(
                                        _error!,
                                        style: GoogleFonts.inter(
                                          fontSize: 12.5,
                                          fontWeight: FontWeight.w500,
                                          color: _errorRed,
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ],
                            const SizedBox(height: 28),
                            TfPressable(
                              pressedScale: 0.98,
                              enableHaptic: !_saving,
                              onTap: _saving
                                  ? null
                                  : () {
                                      if (_step == 0) _submitStep1();
                                      if (_step == 1) _submitStep2();
                                      if (_step == 2) _submitStep3AndComplete();
                                    },
                              child: Container(
                                width: double.infinity,
                                height: 52,
                                decoration: BoxDecoration(
                                  color: TfColors.primary,
                                  borderRadius: BorderRadius.circular(14),
                                ),
                                alignment: Alignment.center,
                                child: _saving
                                    ? const SizedBox(
                                        width: 20,
                                        height: 20,
                                        child: CircularProgressIndicator(
                                          color: Colors.white,
                                          strokeWidth: 2.2,
                                        ),
                                      )
                                    : Text(
                                        _step == 2 ? 'Complete setup' : 'Continue',
                                        style: GoogleFonts.inter(
                                          fontSize: 15.5,
                                          fontWeight: FontWeight.w600,
                                          color: Colors.white,
                                        ),
                                      ),
                              ),
                            ),
                          ],
                        ),
                      ),
              ),
      ),
    );
  }

  Widget _buildStep1(BuildContext context, Color textPrimary, Color textSecondary) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'About you',
          style: GoogleFonts.inter(
            fontSize: 26,
            fontWeight: FontWeight.w800,
            color: textPrimary,
            letterSpacing: -0.6,
          ),
        ),
        const SizedBox(height: 6),
        Text(
          'Add the essentials people see first.',
          style: GoogleFonts.inter(fontSize: 14, color: textSecondary),
        ),
        const SizedBox(height: 24),

        // Optional avatar picker
        Center(
          child: TfPressable(
            pressedScale: TfMotionMetrics.pressScaleCompact,
            semanticLabel: 'Upload profile photo',
            onTap: _pickAvatar,
            child: Stack(
              children: [
                CircleAvatar(
                  radius: 42,
                  backgroundColor: TfColors.primarySubtle(context),
                  backgroundImage: _avatarDataOrUrl != null
                      ? getAvatarImage(_avatarDataOrUrl!, _api.baseUrl)
                      : null,
                  child: _avatarDataOrUrl == null
                      ? const Icon(Icons.person_outline_rounded, size: 36, color: TfColors.primary)
                      : null,
                ),
                Positioned(
                  right: 0,
                  bottom: 0,
                  child: Container(
                    width: 28,
                    height: 28,
                    decoration: BoxDecoration(
                      color: TfColors.primary,
                      shape: BoxShape.circle,
                      border: Border.all(color: Colors.white, width: 2),
                    ),
                    child: const Icon(Icons.camera_alt_rounded, size: 14, color: Colors.white),
                  ),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 22),

        _buildField('Full name', _nameCtrl, textCapitalization: TextCapitalization.words),
        const SizedBox(height: 14),
        _buildField('Headline or designation', _headlineCtrl, hint: 'e.g. Product Designer'),
        const SizedBox(height: 14),
        _buildField('Location (optional)', _locationCtrl, hint: 'e.g. Kochi, India'),
      ],
    );
  }

  Widget _buildStep2(BuildContext context, Color textPrimary, Color textSecondary) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'Your professional identity',
          style: GoogleFonts.inter(
            fontSize: 26,
            fontWeight: FontWeight.w800,
            color: textPrimary,
            letterSpacing: -0.6,
          ),
        ),
        const SizedBox(height: 6),
        Text(
          'Help people understand what you do.',
          style: GoogleFonts.inter(fontSize: 14, color: textSecondary),
        ),
        const SizedBox(height: 22),

        _buildField('Current role', _roleCtrl, hint: 'e.g. Founder'),
        const SizedBox(height: 10),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: _roleExamples.map((example) {
            final selected = _roleCtrl.text.trim().toLowerCase() == example.toLowerCase();
            return ActionChip(
              label: Text(
                example,
                style: GoogleFonts.inter(
                  fontSize: 12,
                  fontWeight: selected ? FontWeight.w600 : FontWeight.w500,
                  color: selected ? Colors.white : textPrimary,
                ),
              ),
              backgroundColor: selected ? TfColors.primary : TfColors.surfaceSecondary(context),
              side: BorderSide(color: selected ? TfColors.primary : TfColors.border(context)),
              onPressed: () {
                TfHaptics.select();
                setState(() {
                  _roleCtrl.text = example;
                  _error = null;
                });
              },
            );
          }).toList(),
        ),
        const SizedBox(height: 16),
        _buildField('Company or organization (optional)', _companyCtrl),
        const SizedBox(height: 14),
        _buildField(
          'Short bio (optional)',
          _bioCtrl,
          maxLines: 3,
          hint: 'Share a brief introduction...',
        ),
      ],
    );
  }

  Widget _buildStep3(BuildContext context, Color textPrimary, Color textSecondary) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'Your digital card',
          style: GoogleFonts.inter(
            fontSize: 26,
            fontWeight: FontWeight.w800,
            color: textPrimary,
            letterSpacing: -0.6,
          ),
        ),
        const SizedBox(height: 6),
        Text(
          'Preview and configure your first NFC identity card.',
          style: GoogleFonts.inter(fontSize: 14, color: textSecondary),
        ),
        const SizedBox(height: 20),

        // Live preview card (bound strictly to user's actual input)
        Container(
          width: double.infinity,
          padding: const EdgeInsets.all(22),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(20),
            gradient: const LinearGradient(
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
              colors: [Color(0xFF003ED1), Color(0xFF0052FF), Color(0xFF1D78FF)],
            ),
            boxShadow: [
              BoxShadow(
                color: TfColors.primary.withValues(alpha: 0.28),
                blurRadius: 18,
                offset: const Offset(0, 8),
              ),
            ],
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Tapfolio',
                style: GoogleFonts.inter(
                  color: Colors.white.withValues(alpha: 0.9),
                  fontSize: 13,
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: 26),
              Text(
                _cardNameCtrl.text.trim().isEmpty ? 'Your name' : _cardNameCtrl.text.trim(),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: GoogleFonts.inter(
                  color: Colors.white,
                  fontSize: 20,
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: 4),
              Text(
                _cardTitleCtrl.text.trim().isEmpty ? 'Your title' : _cardTitleCtrl.text.trim(),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: GoogleFonts.inter(
                  color: Colors.white.withValues(alpha: 0.85),
                  fontSize: 13.5,
                ),
              ),
            ],
          ),
        ),

        const SizedBox(height: 22),
        _buildField('Card display name', _cardNameCtrl),
        const SizedBox(height: 14),
        _buildField('Professional title', _cardTitleCtrl),
        const SizedBox(height: 14),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
          decoration: BoxDecoration(
            color: TfColors.surfaceSecondary(context),
            borderRadius: BorderRadius.circular(14),
            border: Border.all(color: TfColors.border(context)),
          ),
          child: Material(
            color: Colors.transparent,
            child: SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: Text(
                'Public profile visibility',
                style: GoogleFonts.inter(
                  fontSize: 14,
                  fontWeight: FontWeight.w600,
                  color: textPrimary,
                ),
              ),
              subtitle: Text(
                _isPublic ? 'Anyone with your link can view your card' : 'Only visible to you',
                style: GoogleFonts.inter(fontSize: 12, color: textSecondary),
              ),
              value: _isPublic,
              onChanged: (v) => setState(() => _isPublic = v),
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildCompletionStep(
    BuildContext context,
    Color textPrimary,
    Color textSecondary,
  ) {
    return LayoutBuilder(
      key: const ValueKey('setup-step-done'),
      builder: (context, constraints) {
        return SingleChildScrollView(
          physics: const ClampingScrollPhysics(),
          child: ConstrainedBox(
            constraints: BoxConstraints(
              minWidth: constraints.maxWidth,
              minHeight: constraints.maxHeight,
            ),
            child: Padding(
              padding: const EdgeInsets.fromLTRB(24, 16, 24, 24),
              child: Column(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                crossAxisAlignment: CrossAxisAlignment.center,
                children: [
                  const SizedBox(height: 16),
                  Semantics(
                    liveRegion: true,
                    label: 'Your identity is ready. Your Tapfolio profile has been set up successfully.',
                    child: SizedBox(
                      width: double.infinity,
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        crossAxisAlignment: CrossAxisAlignment.center,
                        children: [
                          const TfSuccessCheck(
                            size: 84,
                            color: _successGreen,
                            triggerHaptic: false,
                          ),
                          const SizedBox(height: 28),
                          Text(
                            'Your identity is ready.',
                            textAlign: TextAlign.center,
                            style: GoogleFonts.inter(
                              fontSize: 28,
                              fontWeight: FontWeight.w800,
                              color: textPrimary,
                              letterSpacing: -0.6,
                            ),
                          ),
                          const SizedBox(height: 10),
                          Text(
                            'Your Tapfolio profile has been set up successfully.',
                            textAlign: TextAlign.center,
                            style: GoogleFonts.inter(
                              fontSize: 15,
                              color: textSecondary,
                              height: 1.45,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  Padding(
                    padding: const EdgeInsets.only(top: 32),
                    child: TfPressable(
                      pressedScale: 0.98,
                      semanticLabel: 'Go to Dashboard',
                      onTap: _finishToDashboard,
                      child: Container(
                        width: double.infinity,
                        height: 54,
                        decoration: BoxDecoration(
                          color: TfColors.primary,
                          borderRadius: BorderRadius.circular(14),
                        ),
                        alignment: Alignment.center,
                        child: Text(
                          'Go to Dashboard',
                          style: GoogleFonts.inter(
                            fontSize: 15.5,
                            fontWeight: FontWeight.w600,
                            color: Colors.white,
                          ),
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }

  Widget _buildField(
    String label,
    TextEditingController controller, {
    String? hint,
    int maxLines = 1,
    TextCapitalization textCapitalization = TextCapitalization.sentences,
  }) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          label,
          style: GoogleFonts.inter(
            fontSize: 13,
            fontWeight: FontWeight.w600,
            color: TfColors.textPrimary(context),
          ),
        ),
        const SizedBox(height: 6),
        TextField(
          controller: controller,
          maxLines: maxLines,
          textCapitalization: textCapitalization,
          onChanged: (_) => setState(() => _error = null),
          style: GoogleFonts.inter(
            fontSize: 14.5,
            color: TfColors.textPrimary(context),
          ),
          decoration: InputDecoration(
            hintText: hint,
            filled: true,
            fillColor: TfColors.surfaceSecondary(context),
          ),
        ),
      ],
    );
  }
}
