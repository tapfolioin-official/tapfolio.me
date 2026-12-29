import 'package:flutter/material.dart';
import 'package:font_awesome_flutter/font_awesome_flutter.dart';
import 'package:google_fonts/google_fonts.dart';
import '../core/design_system/design_system.dart';
import '../core/motion/app_motion.dart';
import '../features/auth/register/registration_controller.dart';
import '../features/auth/register/registration_models.dart';
import '../features/auth/register/registration_repository.dart';
import '../features/auth/register/registration_validators.dart';
import '../services/api_service.dart';
import '../services/google_auth_service.dart';
import 'email_verification_screen.dart';

/// 03 / 20 — Completely rewritten, production-grade RegisterScreen.
///
/// Aligns strictly with Tapfolio's verified backend contract:
/// 1. Stage 1: Full Name, Email Address, Password, Confirm Password (with
///    real-time + on-submit Unicode-safe validation & honest strength meter).
/// 2. Stage 2: Inline Email OTP Verification (`send-otp` -> `verify-otp` ->
///    `register` returning HTTP `201` + session token/transactionKey).
/// - Password is NEVER logged, persisted, or passed through route arguments.
/// - Duplicate taps blocked cleanly via controller in-flight lock.
/// - Seamless visual parity with 01 SplashScreen and 02 LoginScreen.
class RegisterScreen extends StatefulWidget {
  final VoidCallback onLoginSuccess;

  /// Optional repository injection for deterministic unit/widget testing.
  @visibleForTesting
  final RegistrationRepository? repositoryOverride;

  const RegisterScreen({
    super.key,
    required this.onLoginSuccess,
    @visibleForTesting this.repositoryOverride,
  });

  @override
  State<RegisterScreen> createState() => _RegisterScreenState();
}

class _RegisterScreenState extends State<RegisterScreen>
    with TickerProviderStateMixin {
  static const Color _deepNavy = Color(0xFF07122B);
  static const Color _errorRed = Color(0xFFDC2626);
  static const Color _successGreen = Color(0xFF0D7A54);

  final ApiService _apiService = ApiService();
  late final RegistrationController _controller;

  final _nameCtrl = TextEditingController();
  final _emailCtrl = TextEditingController();
  final _passwordCtrl = TextEditingController();
  final _confirmCtrl = TextEditingController();

  final _nameFocus = FocusNode();
  final _emailFocus = FocusNode();
  final _passwordFocus = FocusNode();
  final _confirmFocus = FocusNode();

  bool _obscurePassword = true;
  bool _obscureConfirm = true;
  bool _isGoogleLoading = false;
  String? _googleError;
  bool _entranceStarted = false;
  bool _pushedVerificationScreen = false;

  late final AnimationController _entranceCtrl;
  late final AnimationController _shakeCtrl;
  late final AnimationController _successCtrl;
  late final Animation<double> _shakeOffset;
  late final Animation<double> _successScale;
  late final Animation<double> _successCheckDraw;
  String? _shakingField;

  @override
  void initState() {
    super.initState();
    _controller = RegistrationController(repository: widget.repositoryOverride);
    _controller.addListener(_onStateChanged);

    _entranceCtrl = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 520),
    );

    // Subtle field-only shake: 0 -> -5 -> +5 -> -3 -> +3 -> 0 (300ms)
    _shakeCtrl = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 300),
    );
    _shakeOffset = TweenSequence<double>([
      TweenSequenceItem(tween: Tween(begin: 0, end: -5), weight: 18),
      TweenSequenceItem(tween: Tween(begin: -5, end: 5), weight: 22),
      TweenSequenceItem(tween: Tween(begin: 5, end: -3), weight: 22),
      TweenSequenceItem(tween: Tween(begin: -3, end: 3), weight: 20),
      TweenSequenceItem(tween: Tween(begin: 3, end: 0), weight: 18),
    ]).animate(CurvedAnimation(parent: _shakeCtrl, curve: Curves.easeOutCubic));

    // Success checkmark animation (300ms draw + 150ms settle)
    _successCtrl = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 450),
    );
    _successScale = TweenSequence<double>([
      TweenSequenceItem(
        tween: Tween(begin: 0.85, end: 1.06).chain(CurveTween(curve: Curves.easeOutCubic)),
        weight: 60,
      ),
      TweenSequenceItem(
        tween: Tween(begin: 1.06, end: 1.0).chain(CurveTween(curve: Curves.easeInOutCubic)),
        weight: 40,
      ),
    ]).animate(_successCtrl);
    _successCheckDraw = CurvedAnimation(
      parent: _successCtrl,
      curve: const Interval(0.15, 0.78, curve: Curves.easeOutCubic),
    );

    for (final c in [_nameCtrl, _emailCtrl, _passwordCtrl, _confirmCtrl]) {
      c.addListener(_onAccountInputChanged);
    }
    for (final f in [_nameFocus, _emailFocus, _passwordFocus, _confirmFocus]) {
      f.addListener(() {
        if (mounted) setState(() {});
      });
    }
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (!_entranceStarted) {
      _entranceStarted = true;
      if (TfMotionConfig.isReduced(context)) {
        _entranceCtrl.value = 1.0;
      } else {
        _entranceCtrl.forward();
      }
    }
  }

  @override
  void dispose() {
    _controller.removeListener(_onStateChanged);
    _controller.dispose();
    _entranceCtrl.dispose();
    _shakeCtrl.dispose();
    _successCtrl.dispose();
    _nameCtrl.dispose();
    _emailCtrl.dispose();
    _passwordCtrl.dispose();
    _confirmCtrl.dispose();
    _nameFocus.dispose();
    _emailFocus.dispose();
    _passwordFocus.dispose();
    _confirmFocus.dispose();
    super.dispose();
  }

  void _onAccountInputChanged() {
    if (_googleError != null) {
      setState(() => _googleError = null);
    }
    _controller.onAccountFieldEdited(
      name: _nameCtrl.text,
      email: _emailCtrl.text,
      password: _passwordCtrl.text,
      confirmPassword: _confirmCtrl.text,
    );
  }

  void _onStateChanged() {
    if (!mounted) return;
    final s = _controller.state;

    if (s is RegistrationInvalidForm) {
      _focusField(s.firstInvalidField);
      _triggerFieldShake(s.firstInvalidField);
    } else if (s is RegistrationVerificationRequired && !_pushedVerificationScreen) {
      _pushedVerificationScreen = true;
      TfMotionNav.push(
        context,
        EmailVerificationScreen(
          controller: _controller,
          onVerifiedSession: widget.onLoginSuccess,
          onVerifiedWithoutSession: () {
            if (!mounted) return;
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(
                content: Text('Account created. You can now sign in.'),
                backgroundColor: _successGreen,
              ),
            );
            Navigator.of(context).popUntil((r) => r.isFirst);
          },
        ),
      ).then((_) {
        _pushedVerificationScreen = false;
      });
    }

    setState(() {});
  }

  void _focusField(String key) {
    switch (key) {
      case 'name':
        _nameFocus.requestFocus();
        break;
      case 'email':
        _emailFocus.requestFocus();
        break;
      case 'password':
        _passwordFocus.requestFocus();
        break;
      case 'confirmPassword':
        _confirmFocus.requestFocus();
        break;
    }
  }

  void _triggerFieldShake(String field) {
    if (TfMotionConfig.isReduced(context)) return;
    TfHaptics.warning();
    _shakingField = field;
    _shakeCtrl.forward(from: 0);
  }

  Future<void> _submitAccount() async {
    FocusScope.of(context).unfocus();
    await _controller.submitAccountDetails(
      name: _nameCtrl.text,
      email: _emailCtrl.text,
      password: _passwordCtrl.text,
      confirmPassword: _confirmCtrl.text,
    );
  }

  Future<void> _handleGoogleSignIn() async {
    if (_isGoogleLoading || _controller.state is RegistrationSubmitting) return;
    setState(() {
      _isGoogleLoading = true;
      _googleError = null;
    });

    final result = await GoogleAuthService.instance.signInAndAuthenticate(_apiService);
    if (!mounted) return;

    if (result.success) {
      setState(() => _isGoogleLoading = false);
      try {
        await _apiService.initProfile();
      } catch (_) {}
      if (mounted) {
        widget.onLoginSuccess();
        final nav = Navigator.of(context);
        if (nav.canPop()) nav.popUntil((r) => r.isFirst);
      }
    } else if (result.isCancelled) {
      setState(() => _isGoogleLoading = false);
    } else {
      setState(() {
        _isGoogleLoading = false;
        _googleError = result.error ?? 'Google Sign-In failed. Please try again.';
      });
    }
  }

  bool get _isLight => Theme.of(context).brightness == Brightness.light;
  Color get _textColor => _isLight ? _deepNavy : TfColors.textPrimaryDark;
  Color get _subtitleColor => TfColors.textSecondary(context);
  Color get _cardBorder => TfColors.border(context);

  Map<String, String> get _fieldErrors {
    final s = _controller.state;
    if (s is RegistrationInvalidForm) return s.fieldErrors;
    if (s is RegistrationEditing) return s.fieldErrors;
    return const {};
  }

  Widget _entranceStage({
    required double start,
    required double end,
    double slideY = 12,
    double scaleFrom = 1.0,
    required Widget child,
  }) {
    final anim = CurvedAnimation(
      parent: _entranceCtrl,
      curve: Interval(start, end, curve: Curves.easeOutCubic),
    );
    return AnimatedBuilder(
      animation: anim,
      builder: (_, c) {
        final t = anim.value;
        Widget out = Opacity(opacity: t, child: c);
        if (slideY != 0) {
          out = Transform.translate(offset: Offset(0, slideY * (1 - t)), child: out);
        }
        if (scaleFrom != 1.0) {
          out = Transform.scale(scale: scaleFrom + (1.0 - scaleFrom) * t, child: out);
        }
        return out;
      },
      child: child,
    );
  }

  Widget _wrapShake(String fieldKey, Widget child) {
    return AnimatedBuilder(
      animation: _shakeOffset,
      builder: (_, c) {
        final dx = (_shakingField == fieldKey && !TfMotionConfig.isReduced(context))
            ? _shakeOffset.value
            : 0.0;
        return Transform.translate(offset: Offset(dx, 0), child: c);
      },
      child: child,
    );
  }

  Widget _buildAuthField({
    required String fieldKey,
    required TextEditingController controller,
    required FocusNode focusNode,
    required String label,
    required IconData icon,
    String? error,
    bool obscureText = false,
    TextCapitalization textCapitalization = TextCapitalization.none,
    TextInputType keyboardType = TextInputType.text,
    TextInputAction textInputAction = TextInputAction.next,
    Iterable<String>? autofillHints,
    ValueChanged<String>? onSubmitted,
    Widget? suffixIcon,
    bool enabled = true,
  }) {
    final hasError = error != null && error.isNotEmpty;
    final isFocused = focusNode.hasFocus;
    final borderColor = hasError
        ? _errorRed
        : isFocused
            ? TfColors.primary
            : _cardBorder;
    final fillColor = _isLight
        ? (isFocused ? Colors.white : const Color(0xFFF4F7FC))
        : const Color(0xFF14171E);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _wrapShake(
          fieldKey,
          AnimatedContainer(
            duration: TfMotionConfig.resolve(context, TfMotionDurations.micro),
            curve: TfMotionCurves.enter,
            decoration: BoxDecoration(
              color: fillColor,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(
                color: borderColor,
                width: (isFocused || hasError) ? 1.5 : 1.0,
              ),
              boxShadow: (isFocused && !hasError && _isLight)
                  ? [
                      BoxShadow(
                        color: TfColors.primary.withValues(alpha: 0.10),
                        blurRadius: 10,
                        offset: const Offset(0, 3),
                      ),
                    ]
                  : null,
            ),
            child: TextField(
              controller: controller,
              focusNode: focusNode,
              enabled: enabled,
              obscureText: obscureText,
              textCapitalization: textCapitalization,
              keyboardType: keyboardType,
              textInputAction: textInputAction,
              autofillHints: autofillHints,
              onSubmitted: onSubmitted,
              style: GoogleFonts.inter(
                fontSize: 14.5,
                fontWeight: FontWeight.w500,
                color: _textColor,
              ),
              decoration: InputDecoration(
                labelText: label,
                labelStyle: GoogleFonts.inter(
                  fontSize: 13.5,
                  color: hasError
                      ? _errorRed
                      : isFocused
                          ? TfColors.primary
                          : _subtitleColor,
                ),
                floatingLabelStyle: GoogleFonts.inter(
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                  color: hasError
                      ? _errorRed
                      : isFocused
                          ? TfColors.primary
                          : _subtitleColor,
                ),
                prefixIcon: Icon(
                  icon,
                  size: 20,
                  color: hasError
                      ? _errorRed
                      : isFocused
                          ? TfColors.primary
                          : _subtitleColor,
                ),
                suffixIcon: suffixIcon,
                border: InputBorder.none,
                enabledBorder: InputBorder.none,
                focusedBorder: InputBorder.none,
                contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
              ),
            ),
          ),
        ),
        AnimatedSize(
          duration: TfMotionConfig.resolve(context, TfMotionDurations.standard),
          curve: TfMotionCurves.enter,
          alignment: Alignment.topLeft,
          child: hasError
              ? Semantics(
                  liveRegion: true,
                  child: Padding(
                    padding: const EdgeInsets.only(top: 6, left: 4),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Icon(Icons.error_rounded, size: 15, color: _errorRed),
                        const SizedBox(width: 6),
                        Expanded(
                          child: Text(
                            error,
                            style: GoogleFonts.inter(
                              fontSize: 12.2,
                              fontWeight: FontWeight.w500,
                              color: _errorRed,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                )
              : const SizedBox.shrink(),
        ),
      ],
    );
  }

  Widget _buildPasswordStrengthBar() {
    final strength = RegistrationValidators.evaluatePasswordStrength(_passwordCtrl.text);
    if (strength == PasswordStrengthLevel.none) return const SizedBox.shrink();

    final (activeCount, label, color) = switch (strength) {
      PasswordStrengthLevel.weak => (1, 'Weak', _errorRed),
      PasswordStrengthLevel.moderate => (2, 'Moderate', const Color(0xFFD97706)),
      PasswordStrengthLevel.strong => (3, 'Strong', _successGreen),
      PasswordStrengthLevel.none => (0, '', Colors.transparent),
    };

    return Padding(
      padding: const EdgeInsets.only(top: 8, left: 2, right: 2),
      child: Row(
        children: [
          for (int i = 0; i < 3; i++) ...[
            if (i > 0) const SizedBox(width: 6),
            Expanded(
              child: AnimatedContainer(
                duration: TfMotionConfig.resolve(context, TfMotionDurations.micro),
                height: 3.5,
                decoration: BoxDecoration(
                  color: i < activeCount ? color : _cardBorder,
                  borderRadius: TfRadius.pillAll,
                ),
              ),
            ),
          ],
          const SizedBox(width: 10),
          Text(
            label,
            style: GoogleFonts.inter(
              fontSize: 11.5,
              fontWeight: FontWeight.w600,
              color: color,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildPrimaryButton({
    required String label,
    required bool isBusy,
    required bool isSuccess,
    required VoidCallback? onTap,
    String successLabel = 'Account Created',
  }) {
    final bgColor = isSuccess ? _successGreen : TfColors.primary;
    return TfPressable(
      pressedScale: 0.98,
      enableHaptic: !isBusy && !isSuccess,
      semanticLabel: isSuccess ? successLabel : isBusy ? 'Processing' : label,
      onTap: (isBusy || isSuccess) ? null : onTap,
      child: AnimatedContainer(
        duration: TfMotionConfig.resolve(context, const Duration(milliseconds: 180)),
        curve: TfMotionCurves.enter,
        width: double.infinity,
        height: 52,
        decoration: BoxDecoration(
          color: bgColor,
          borderRadius: BorderRadius.circular(14),
          boxShadow: [
            BoxShadow(
              color: bgColor.withValues(alpha: _isLight ? 0.28 : 0.36),
              blurRadius: 16,
              offset: const Offset(0, 6),
            ),
          ],
        ),
        alignment: Alignment.center,
        child: AnimatedSwitcher(
          duration: TfMotionConfig.resolve(context, const Duration(milliseconds: 180)),
          child: isSuccess
              ? AnimatedBuilder(
                  key: const ValueKey('reg-success'),
                  animation: _successCtrl,
                  builder: (_, _) => Transform.scale(
                    scale: _successScale.value,
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        SizedBox(
                          width: 20,
                          height: 20,
                          child: CustomPaint(
                            painter: _RegCheckPainter(progress: _successCheckDraw.value),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Flexible(
                          child: Text(
                            successLabel,
                            overflow: TextOverflow.ellipsis,
                            style: GoogleFonts.inter(
                              fontSize: 15,
                              fontWeight: FontWeight.w700,
                              color: Colors.white,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                )
              : isBusy
                  ? const SizedBox(
                      key: ValueKey('reg-loading'),
                      width: 20,
                      height: 20,
                      child: CircularProgressIndicator(
                        color: Colors.white,
                        strokeWidth: 2.2,
                      ),
                    )
                  : Text(
                      label,
                      key: ValueKey('reg-idle-$label'),
                      style: GoogleFonts.inter(
                        fontSize: 15.5,
                        fontWeight: FontWeight.w700,
                        color: Colors.white,
                      ),
                    ),
        ),
      ),
    );
  }

  Widget _buildAccountStage(RegistrationState s) {
    final errors = _fieldErrors;
    final isSubmitting = s is RegistrationSubmitting || _isGoogleLoading;
    final isSuccess = s is RegistrationSuccess;
    final bannerFailure = s is RegistrationFailure ? s : null;
    final bannerText = bannerFailure?.message ?? _googleError;
    final isConflict = bannerFailure?.type == RegistrationFailureType.emailAlreadyRegistered;
    final isNetwork = bannerFailure?.type == RegistrationFailureType.networkError;

    return AutofillGroup(
      key: const ValueKey('stage-account'),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _entranceStage(
            start: 0.08,
            end: 0.62,
            slideY: 12,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Create your account',
                  style: GoogleFonts.inter(
                    fontSize: 24,
                    fontWeight: FontWeight.w800,
                    color: _textColor,
                    letterSpacing: -0.5,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  'Get started with your digital identity.',
                  style: GoogleFonts.inter(
                    fontSize: 13.5,
                    color: _subtitleColor,
                  ),
                ),
              ],
            ),
          ),

          const SizedBox(height: 20),

          // Calm banner for conflict, network, rate limit, or server error
          AnimatedSize(
            duration: TfMotionConfig.resolve(context, TfMotionDurations.standard),
            curve: TfMotionCurves.enter,
            child: bannerText != null
                ? Container(
                    width: double.infinity,
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
                    margin: const EdgeInsets.only(bottom: 16),
                    decoration: BoxDecoration(
                      color: isNetwork
                          ? const Color(0xFFFFFBEB)
                          : _errorRed.withValues(alpha: 0.07),
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(
                        color: isNetwork
                            ? const Color(0xFFF59E0B).withValues(alpha: 0.35)
                            : _errorRed.withValues(alpha: 0.22),
                      ),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Icon(
                              isNetwork ? Icons.wifi_off_rounded : Icons.error_outline_rounded,
                              size: 18,
                              color: isNetwork ? const Color(0xFFB45309) : _errorRed,
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Text(
                                bannerText,
                                style: GoogleFonts.inter(
                                  fontSize: 12.5,
                                  fontWeight: FontWeight.w500,
                                  color: isNetwork ? const Color(0xFF92400E) : _errorRed,
                                ),
                              ),
                            ),
                          ],
                        ),
                        if (isConflict) ...[
                          const SizedBox(height: 6),
                          Align(
                            alignment: Alignment.centerRight,
                            child: TextButton(
                              onPressed: () => Navigator.maybePop(context),
                              style: TextButton.styleFrom(
                                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                                minimumSize: Size.zero,
                                tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                              ),
                              child: Text(
                                'Sign In instead →',
                                style: GoogleFonts.inter(
                                  fontSize: 12.5,
                                  fontWeight: FontWeight.w700,
                                  color: TfColors.primary,
                                ),
                              ),
                            ),
                          ),
                        ],
                      ],
                    ),
                  )
                : const SizedBox.shrink(),
          ),

          // Full Name
          _entranceStage(
            start: 0.14,
            end: 0.68,
            slideY: 10,
            child: _buildAuthField(
              fieldKey: 'name',
              controller: _nameCtrl,
              focusNode: _nameFocus,
              label: 'Full Name',
              icon: Icons.person_outline_rounded,
              error: errors['name'],
              enabled: !isSuccess,
              textCapitalization: TextCapitalization.words,
              keyboardType: TextInputType.name,
              autofillHints: const [AutofillHints.name],
              onSubmitted: (_) => _emailFocus.requestFocus(),
            ),
          ),

          const SizedBox(height: 12),

          // Email Address
          _entranceStage(
            start: 0.20,
            end: 0.74,
            slideY: 10,
            child: _buildAuthField(
              fieldKey: 'email',
              controller: _emailCtrl,
              focusNode: _emailFocus,
              label: 'Email Address',
              icon: Icons.email_outlined,
              error: errors['email'],
              enabled: !isSuccess,
              keyboardType: TextInputType.emailAddress,
              autofillHints: const [AutofillHints.email],
              onSubmitted: (_) => _passwordFocus.requestFocus(),
            ),
          ),

          const SizedBox(height: 12),

          // Password + honest strength indicator
          _entranceStage(
            start: 0.26,
            end: 0.80,
            slideY: 10,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                _buildAuthField(
                  fieldKey: 'password',
                  controller: _passwordCtrl,
                  focusNode: _passwordFocus,
                  label: 'Password',
                  icon: Icons.lock_outline_rounded,
                  error: errors['password'],
                  enabled: !isSuccess,
                  obscureText: _obscurePassword,
                  autofillHints: const [AutofillHints.newPassword],
                  onSubmitted: (_) => _confirmFocus.requestFocus(),
                  suffixIcon: IconButton(
                    tooltip: _obscurePassword ? 'Show password' : 'Hide password',
                    onPressed: () {
                      TfHaptics.select();
                      setState(() => _obscurePassword = !_obscurePassword);
                    },
                    icon: AnimatedSwitcher(
                      duration: TfMotionConfig.resolve(context, TfMotionDurations.micro),
                      child: Icon(
                        _obscurePassword ? Icons.visibility_off_outlined : Icons.visibility_outlined,
                        key: ValueKey(_obscurePassword),
                        size: 20,
                        color: errors['password'] != null ? _errorRed : _subtitleColor,
                      ),
                    ),
                  ),
                ),
                _buildPasswordStrengthBar(),
                Padding(
                  padding: const EdgeInsets.only(top: 5, left: 4),
                  child: Text(
                    'At least 6 characters.',
                    style: GoogleFonts.inter(
                      fontSize: 11.5,
                      color: _subtitleColor.withValues(alpha: 0.85),
                    ),
                  ),
                ),
              ],
            ),
          ),

          const SizedBox(height: 12),

          // Confirm Password
          _entranceStage(
            start: 0.32,
            end: 0.86,
            slideY: 10,
            child: _buildAuthField(
              fieldKey: 'confirmPassword',
              controller: _confirmCtrl,
              focusNode: _confirmFocus,
              label: 'Confirm Password',
              icon: Icons.lock_outline_rounded,
              error: errors['confirmPassword'],
              enabled: !isSuccess,
              obscureText: _obscureConfirm,
              textInputAction: TextInputAction.done,
              autofillHints: const [AutofillHints.newPassword],
              onSubmitted: (_) => _submitAccount(),
              suffixIcon: IconButton(
                tooltip: _obscureConfirm ? 'Show confirm password' : 'Hide confirm password',
                onPressed: () {
                  TfHaptics.select();
                  setState(() => _obscureConfirm = !_obscureConfirm);
                },
                icon: AnimatedSwitcher(
                  duration: TfMotionConfig.resolve(context, TfMotionDurations.micro),
                  child: Icon(
                    _obscureConfirm ? Icons.visibility_off_outlined : Icons.visibility_outlined,
                    key: ValueKey(_obscureConfirm),
                    size: 20,
                    color: errors['confirmPassword'] != null ? _errorRed : _subtitleColor,
                  ),
                ),
              ),
            ),
          ),

          const SizedBox(height: 20),

          // Primary CTA
          _entranceStage(
            start: 0.38,
            end: 0.92,
            slideY: 8,
            scaleFrom: 0.98,
            child: _buildPrimaryButton(
              label: 'Create account',
              isBusy: isSubmitting && !_isGoogleLoading,
              isSuccess: isSuccess,
              onTap: _submitAccount,
            ),
          ),

          const SizedBox(height: 18),

          // Existing Google OAuth option (only real supported provider)
          _entranceStage(
            start: 0.44,
            end: 1.0,
            slideY: 6,
            child: Column(
              children: [
                Row(
                  children: [
                    Expanded(child: Divider(color: _cardBorder)),
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 12),
                      child: Text(
                        'or continue with',
                        style: GoogleFonts.inter(
                          fontSize: 12.5,
                          color: _subtitleColor,
                          fontWeight: FontWeight.w500,
                        ),
                      ),
                    ),
                    Expanded(child: Divider(color: _cardBorder)),
                  ],
                ),
                const SizedBox(height: 14),
                TfPressable(
                  pressedScale: TfMotionMetrics.pressScaleButton,
                  semanticLabel: 'Continue with Google',
                  onTap: isSubmitting ? null : _handleGoogleSignIn,
                  child: Container(
                    width: double.infinity,
                    height: 50,
                    decoration: BoxDecoration(
                      color: _isLight ? const Color(0xFFF4F7FC) : Colors.white.withValues(alpha: 0.06),
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: _cardBorder),
                    ),
                    alignment: Alignment.center,
                    child: _isGoogleLoading
                        ? const SizedBox(
                            width: 18,
                            height: 18,
                            child: CircularProgressIndicator(strokeWidth: 2, color: TfColors.primary),
                          )
                        : Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 12),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                const FaIcon(
                                  FontAwesomeIcons.google,
                                  color: Color(0xFF4285F4),
                                  size: 17,
                                ),
                                const SizedBox(width: 10),
                                Flexible(
                                  child: Text(
                                    'Continue with Google',
                                    overflow: TextOverflow.ellipsis,
                                    style: GoogleFonts.inter(
                                      fontWeight: FontWeight.w600,
                                      fontSize: 14,
                                      color: _textColor,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                  ),
                ),
                const SizedBox(height: 16),
                TextButton(
                  onPressed: isSubmitting ? null : () => Navigator.maybePop(context),
                  child: FittedBox(
                    fit: BoxFit.scaleDown,
                    child: RichText(
                      text: TextSpan(
                        style: GoogleFonts.inter(fontSize: 13, color: _subtitleColor),
                        children: [
                          const TextSpan(text: 'Already have an account? '),
                          TextSpan(
                            text: 'Sign in',
                            style: GoogleFonts.inter(
                              color: TfColors.primary,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final s = _controller.state;
    final isLight = _isLight;
    final sheetBg = isLight ? Colors.white : const Color(0xFF14171E);

    return Scaffold(
      backgroundColor: isLight ? const Color(0xFFEEF4FF) : const Color(0xFF0C0E12),
      body: Stack(
        fit: StackFit.expand,
        children: [
          CustomPaint(painter: _RegisterBackdropPainter(isLight: isLight)),
          SafeArea(
            bottom: false,
            child: LayoutBuilder(
              builder: (context, constraints) {
                final compact = constraints.maxHeight < 640;
                return SingleChildScrollView(
                  physics: const ClampingScrollPhysics(),
                  keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
                  child: ConstrainedBox(
                    constraints: BoxConstraints(minHeight: constraints.maxHeight),
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        // Compact header with back button & logo
                        Padding(
                          padding: const EdgeInsets.fromLTRB(8, 6, 16, 0),
                          child: Row(
                            children: [
                              IconButton(
                                tooltip: 'Back',
                                icon: Icon(
                                  Icons.arrow_back_ios_new_rounded,
                                  color: _textColor,
                                  size: 19,
                                ),
                                onPressed: () {
                                  if (_controller.state is RegistrationVerificationRequired) {
                                    _controller.returnToAccountForm();
                                  } else {
                                    Navigator.maybePop(context);
                                  }
                                },
                              ),
                              const Spacer(),
                              Image.asset(
                                'assets/logo.png',
                                width: 26,
                                height: 26,
                                fit: BoxFit.contain,
                                errorBuilder: (_, _, _) => const SizedBox.shrink(),
                              ),
                              const SizedBox(width: 7),
                              Text(
                                'Tapfolio',
                                style: GoogleFonts.inter(
                                  fontSize: 17,
                                  fontWeight: FontWeight.w700,
                                  color: _textColor,
                                  letterSpacing: -0.4,
                                ),
                              ),
                              const Spacer(),
                              const SizedBox(width: 48),
                            ],
                          ),
                        ),

                        SizedBox(height: compact ? 10 : 18),

                        // Rounded white form surface
                        Container(
                          width: double.infinity,
                          constraints: BoxConstraints(
                            minHeight: (constraints.maxHeight * 0.72).clamp(440.0, 780.0),
                          ),
                          padding: EdgeInsets.fromLTRB(
                            24,
                            compact ? 22 : 28,
                            24,
                            MediaQuery.paddingOf(context).bottom + 24,
                          ),
                          decoration: BoxDecoration(
                            color: sheetBg,
                            borderRadius: const BorderRadius.vertical(top: Radius.circular(28)),
                            boxShadow: isLight
                                ? [
                                    BoxShadow(
                                      color: const Color(0xFF0A2540).withValues(alpha: 0.06),
                                      blurRadius: 28,
                                      offset: const Offset(0, -6),
                                    ),
                                  ]
                                : null,
                          ),
                          child: _buildAccountStage(s),
                        ),
                      ],
                    ),
                  ),
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}

class _RegCheckPainter extends CustomPainter {
  final double progress;
  const _RegCheckPainter({required this.progress});

  @override
  void paint(Canvas canvas, Size size) {
    final p = Paint()
      ..color = Colors.white
      ..strokeWidth = 2.4
      ..style = PaintingStyle.stroke
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;

    final path = Path()
      ..moveTo(size.width * 0.16, size.height * 0.52)
      ..lineTo(size.width * 0.40, size.height * 0.76)
      ..lineTo(size.width * 0.84, size.height * 0.26);

    for (final metric in path.computeMetrics()) {
      canvas.drawPath(metric.extractPath(0, metric.length * progress), p);
    }
  }

  @override
  bool shouldRepaint(covariant _RegCheckPainter oldDelegate) =>
      oldDelegate.progress != progress;
}

class _RegisterBackdropPainter extends CustomPainter {
  final bool isLight;
  const _RegisterBackdropPainter({required this.isLight});

  @override
  void paint(Canvas canvas, Size size) {
    canvas.drawRect(
      Offset.zero & size,
      Paint()
        ..shader = LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: isLight
              ? const [Color(0xFFFFFFFF), Color(0xFFF3F7FF), Color(0xFFE3ECFF)]
              : const [Color(0xFF0C0E12), Color(0xFF10172A), Color(0xFF0C0E12)],
        ).createShader(Offset.zero & size),
    );
  }

  @override
  bool shouldRepaint(covariant _RegisterBackdropPainter oldDelegate) =>
      oldDelegate.isLight != isLight;
}
