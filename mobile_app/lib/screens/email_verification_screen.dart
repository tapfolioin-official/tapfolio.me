import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:google_fonts/google_fonts.dart';
import '../core/design_system/design_system.dart';
import '../core/motion/app_motion.dart';
import '../features/auth/register/registration_controller.dart';
import '../features/auth/register/registration_models.dart';

/// Stage 02 & 03 — Dedicated Email OTP Verification & Success Screen.
///
/// Fixes:
/// 1. Full-width centered layout for the success badge, heading, and subtitle
///    (previously collapsed to intrinsic width inside SingleChildScrollView).
/// 2. Deterministic, idempotent post-verification navigation that pops the
///    pushed auth stack (`popUntil((r) => r.isFirst)`) so `MainNavigationShell`
///    or `LoginScreen` is always revealed immediately instead of staying stuck.
/// 3. Explicit bottom `Go to dashboard` / `Continue` CTA sharing the exact same
///    idempotent continuation handler as the auto-advance timer.
class EmailVerificationScreen extends StatefulWidget {
  final RegistrationController controller;
  final VoidCallback onVerifiedSession;
  final VoidCallback? onVerifiedWithoutSession;

  const EmailVerificationScreen({
    super.key,
    required this.controller,
    required this.onVerifiedSession,
    this.onVerifiedWithoutSession,
  });

  @override
  State<EmailVerificationScreen> createState() =>
      _EmailVerificationScreenState();
}

class _EmailVerificationScreenState extends State<EmailVerificationScreen>
    with SingleTickerProviderStateMixin {
  static const Color _deepNavy = Color(0xFF07122B);
  static const Color _errorRed = Color(0xFFDC2626);
  static const Color _successGreen = Color(0xFF0D7A54);

  final _otpCtrl = TextEditingController();
  final _otpFocus = FocusNode();
  late final AnimationController _shakeCtrl;
  late final Animation<double> _shakeOffset;

  Timer? _autoContinueTimer;
  bool _enteredSuccessState = false;
  bool _hasContinued = false;
  String? _lastShakenError;

  @override
  void initState() {
    super.initState();
    widget.controller.addListener(_onControllerChanged);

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

    _otpCtrl.addListener(() {
      widget.controller.clearOtpError();
      if (mounted) setState(() {});
    });

    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted && widget.controller.state is RegistrationVerificationRequired) {
        _otpFocus.requestFocus();
      } else if (mounted && widget.controller.state is RegistrationSuccess) {
        _handleSuccessEntered(widget.controller.state as RegistrationSuccess);
      }
    });
  }

  @override
  void dispose() {
    _autoContinueTimer?.cancel();
    widget.controller.removeListener(_onControllerChanged);
    _shakeCtrl.dispose();
    _otpFocus.dispose();
    _otpCtrl.dispose();
    super.dispose();
  }

  void _onControllerChanged() {
    if (!mounted) return;
    final s = widget.controller.state;

    if (s is RegistrationVerificationRequired && s.otpError != null) {
      final isShakeWorthy =
          s.failureType == RegistrationFailureType.invalidOtp ||
              s.failureType == RegistrationFailureType.expiredOtp;
      if (isShakeWorthy && _lastShakenError != s.otpError) {
        _lastShakenError = s.otpError;
        if (!TfMotionConfig.isReduced(context)) {
          TfHaptics.warning();
          _shakeCtrl.forward(from: 0);
        }
      }
    } else if (s is RegistrationVerificationRequired && s.otpError == null) {
      _lastShakenError = null;
    }

    if (s is RegistrationSuccess && !_enteredSuccessState) {
      _handleSuccessEntered(s);
    }

    // Pop back cleanly if backend reported account conflict resetting to Stage 1
    if (s is RegistrationFailure &&
        s.type == RegistrationFailureType.emailAlreadyRegistered) {
      Navigator.maybePop(context);
      return;
    }

    setState(() {});
  }

  void _handleSuccessEntered(RegistrationSuccess s) {
    if (_enteredSuccessState) return;
    _enteredSuccessState = true;
    FocusScope.of(context).unfocus();

    debugPrint('[TRACE-AUTH] Email verified (hasSession=${s.hasSession}). Preparing transition.');

    final reduced = TfMotionConfig.isReduced(context);
    if (!reduced) TfHaptics.success();

    _autoContinueTimer?.cancel();
    _autoContinueTimer = Timer(
      Duration(milliseconds: reduced ? 120 : 950),
      () {
        if (mounted) _continueToDestination(s);
      },
    );
  }

  /// Idempotent continuation shared by both the auto-advance timer and the
  /// explicit bottom primary button — guarantees zero duplicate navigation.
  void _continueToDestination(RegistrationSuccess s) {
    if (_hasContinued || !mounted) return;
    _hasContinued = true;
    _autoContinueTimer?.cancel();

    debugPrint('[TRACE-AUTH] Continuing post-verification (hasSession=${s.hasSession}).');

    if (s.hasSession) {
      // Update root auth state FIRST, then unwind pushed auth routes so
      // MainNavigationShell becomes the top visible route immediately.
      widget.onVerifiedSession();
      final navigator = Navigator.of(context);
      if (navigator.canPop()) {
        navigator.popUntil((route) => route.isFirst);
      }
    } else {
      if (widget.onVerifiedWithoutSession != null) {
        widget.onVerifiedWithoutSession!();
      } else {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(s.message),
            backgroundColor: _successGreen,
          ),
        );
        final navigator = Navigator.of(context);
        if (navigator.canPop()) {
          navigator.popUntil((route) => route.isFirst);
        }
      }
    }
  }

  String _maskEmail(String email) {
    final at = email.indexOf('@');
    if (at <= 1) return email;
    final local = email.substring(0, at);
    final domain = email.substring(at);
    final visible = local.length <= 2 ? local[0] : local.substring(0, 2);
    return '$visible***$domain';
  }

  String _formatCountdown(int seconds) {
    final m = (seconds ~/ 60).toString().padLeft(2, '0');
    final s = (seconds % 60).toString().padLeft(2, '0');
    return '$m:$s';
  }

  Future<void> _submit() async {
    FocusScope.of(context).unfocus();
    await widget.controller.verifyAndRegister(_otpCtrl.text);
  }

  void _changeEmail() {
    if (_enteredSuccessState) return;
    widget.controller.returnToAccountForm();
    Navigator.maybePop(context);
  }

  @override
  Widget build(BuildContext context) {
    final isLight = TfColors.isLight(context);
    final textPrimary = isLight ? _deepNavy : TfColors.textPrimaryDark;
    final textSecondary = TfColors.textSecondary(context);
    final bg = isLight ? Colors.white : const Color(0xFF0C0E12);
    final s = widget.controller.state;
    final isSuccess = s is RegistrationSuccess;

    return PopScope(
      canPop: !isSuccess,
      onPopInvokedWithResult: (didPop, _) {
        if (didPop && widget.controller.state is RegistrationVerificationRequired) {
          widget.controller.returnToAccountForm();
        }
      },
      child: Scaffold(
        backgroundColor: bg,
        appBar: AppBar(
          backgroundColor: bg,
          elevation: 0,
          automaticallyImplyLeading: false,
          centerTitle: true,
          leading: isSuccess
              ? null
              : IconButton(
                  tooltip: 'Back',
                  icon: Icon(
                    Icons.arrow_back_ios_new_rounded,
                    color: textPrimary,
                    size: 19,
                  ),
                  onPressed: _changeEmail,
                ),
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
        ),
        body: SafeArea(
          child: SizedBox(
            width: double.infinity,
            child: AnimatedSwitcher(
              duration: TfMotionConfig.resolve(context, TfMotionDurations.standard),
              switchInCurve: TfMotionCurves.enter,
              switchOutCurve: TfMotionCurves.exit,
              child: isSuccess
                  ? _buildSuccessView(
                      context,
                      isLight: isLight,
                      textPrimary: textPrimary,
                      textSecondary: textSecondary,
                      state: s,
                    )
                  : SingleChildScrollView(
                      key: const ValueKey('otp-form-scroll'),
                      physics: const ClampingScrollPhysics(),
                      keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
                      padding: const EdgeInsets.fromLTRB(24, 24, 24, 32),
                      child: _buildOtpFormView(
                        context,
                        isLight: isLight,
                        textPrimary: textPrimary,
                        textSecondary: textSecondary,
                        state: s is RegistrationVerificationRequired ? s : null,
                      ),
                    ),
            ),
          ),
        ),
      ),
    );
  }

  /// Full-width, mathematically centered success screen with explicit bottom CTA.
  Widget _buildSuccessView(
    BuildContext context, {
    required bool isLight,
    required Color textPrimary,
    required Color textSecondary,
    required RegistrationSuccess state,
  }) {
    final ctaLabel = state.hasSession ? 'Go to dashboard' : 'Continue to sign in';

    return LayoutBuilder(
      key: const ValueKey('otp-success-view'),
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

                  // Perfectly centered badge + heading + subtitle
                  Semantics(
                    liveRegion: true,
                    label: 'Email verified. Your Tapfolio account is ready.',
                    child: SizedBox(
                      width: double.infinity,
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        crossAxisAlignment: CrossAxisAlignment.center,
                        children: [
                          const Center(
                            child: TfSuccessCheck(
                              size: 82,
                              color: _successGreen,
                              triggerHaptic: false,
                            ),
                          ),
                          const SizedBox(height: 28),
                          Text(
                            'Email verified',
                            textAlign: TextAlign.center,
                            style: GoogleFonts.inter(
                              fontSize: 29,
                              fontWeight: FontWeight.w800,
                              color: textPrimary,
                              letterSpacing: -0.6,
                              height: 1.15,
                            ),
                          ),
                          const SizedBox(height: 10),
                          Text(
                            state.hasSession
                                ? 'Your Tapfolio account is ready.'
                                : 'Your email is verified. You can now sign in.',
                            textAlign: TextAlign.center,
                            style: GoogleFonts.inter(
                              fontSize: 15.5,
                              fontWeight: FontWeight.w400,
                              color: textSecondary,
                              height: 1.45,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),

                  // Explicit full-width Continue / Go to dashboard fallback button
                  Padding(
                    padding: const EdgeInsets.only(top: 32),
                    child: SizedBox(
                      width: double.infinity,
                      child: TfPressable(
                        pressedScale: 0.98,
                        semanticLabel: ctaLabel,
                        onTap: () => _continueToDestination(state),
                        child: Container(
                          width: double.infinity,
                          height: 54,
                          decoration: BoxDecoration(
                            color: TfColors.primary,
                            borderRadius: BorderRadius.circular(14),
                          ),
                          alignment: Alignment.center,
                          child: Text(
                            ctaLabel,
                            style: GoogleFonts.inter(
                              fontSize: 15.5,
                              fontWeight: FontWeight.w600,
                              color: Colors.white,
                            ),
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

  Widget _buildOtpFormView(
    BuildContext context, {
    required bool isLight,
    required Color textPrimary,
    required Color textSecondary,
    required RegistrationVerificationRequired? state,
  }) {
    final email = state?.email ?? '';
    final otpError = state?.otpError;
    final isVerifying = state?.isVerifying ?? false;
    final isResending = state?.isResending ?? false;
    final secondsRemaining = state?.resendSecondsRemaining ?? 0;
    final code = _otpCtrl.text;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Container(
          width: 48,
          height: 48,
          decoration: BoxDecoration(
            color: TfColors.primarySubtle(context),
            borderRadius: BorderRadius.circular(14),
          ),
          alignment: Alignment.center,
          child: const Icon(
            Icons.mark_email_read_outlined,
            color: TfColors.primary,
            size: 24,
          ),
        ),
        const SizedBox(height: 18),
        Text(
          'Check your email',
          style: GoogleFonts.inter(
            fontSize: 26,
            fontWeight: FontWeight.w800,
            color: textPrimary,
            letterSpacing: -0.6,
          ),
        ),
        const SizedBox(height: 8),
        Text(
          'We sent a verification code to your email address.',
          style: GoogleFonts.inter(
            fontSize: 14,
            color: textSecondary,
            height: 1.45,
          ),
        ),
        if (email.isNotEmpty) ...[
          const SizedBox(height: 4),
          Text(
            _maskEmail(email),
            style: GoogleFonts.inter(
              fontSize: 14,
              fontWeight: FontWeight.w600,
              color: textPrimary,
            ),
          ),
        ],
        const SizedBox(height: 28),

        // Single accessible TextField driving 6 visual digit cells
        AnimatedBuilder(
          animation: _shakeOffset,
          builder: (_, child) => Transform.translate(
            offset: Offset(
              TfMotionConfig.isReduced(context) ? 0 : _shakeOffset.value,
              0,
            ),
            child: child,
          ),
          child: GestureDetector(
            onTap: () => _otpFocus.requestFocus(),
            child: Stack(
              alignment: Alignment.center,
              children: [
                Opacity(
                  opacity: 0.01,
                  child: SizedBox(
                    height: 58,
                    child: TextField(
                      controller: _otpCtrl,
                      focusNode: _otpFocus,
                      keyboardType: TextInputType.number,
                      maxLength: 6,
                      autofillHints: const [AutofillHints.oneTimeCode],
                      inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                      textInputAction: TextInputAction.done,
                      onSubmitted: (_) => _submit(),
                      decoration: const InputDecoration(
                        counterText: '',
                        border: InputBorder.none,
                        labelText: '6-digit verification code',
                      ),
                    ),
                  ),
                ),
                IgnorePointer(
                  child: Row(
                    children: List.generate(6, (i) {
                      final hasChar = i < code.length;
                      final isActive = _otpFocus.hasFocus &&
                          (i == code.length || (code.length == 6 && i == 5));
                      final borderColor = otpError != null
                          ? _errorRed
                          : isActive
                              ? TfColors.primary
                              : hasChar
                                  ? TfColors.primary.withValues(alpha: 0.45)
                                  : TfColors.border(context);

                      return Expanded(
                        child: AnimatedContainer(
                          duration: TfMotionConfig.resolve(
                            context,
                            TfMotionDurations.micro,
                          ),
                          height: 58,
                          margin: EdgeInsets.only(left: i == 0 ? 0 : 8),
                          decoration: BoxDecoration(
                            color: isLight
                                ? (isActive
                                    ? Colors.white
                                    : const Color(0xFFF4F7FC))
                                : const Color(0xFF14171E),
                            borderRadius: BorderRadius.circular(14),
                            border: Border.all(
                              color: borderColor,
                              width: (isActive || otpError != null) ? 1.6 : 1.0,
                            ),
                          ),
                          alignment: Alignment.center,
                          child: Text(
                            hasChar ? code[i] : '',
                            style: GoogleFonts.inter(
                              fontSize: 22,
                              fontWeight: FontWeight.w700,
                              color: textPrimary,
                            ),
                          ),
                        ),
                      );
                    }),
                  ),
                ),
              ],
            ),
          ),
        ),

        AnimatedSize(
          duration: TfMotionConfig.resolve(context, TfMotionDurations.standard),
          curve: TfMotionCurves.enter,
          alignment: Alignment.topLeft,
          child: otpError != null
              ? Semantics(
                  liveRegion: true,
                  child: Padding(
                    padding: const EdgeInsets.only(top: 10, left: 2),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Icon(Icons.error_rounded, size: 16, color: _errorRed),
                        const SizedBox(width: 6),
                        Expanded(
                          child: Text(
                            otpError,
                            style: GoogleFonts.inter(
                              color: _errorRed,
                              fontSize: 12.5,
                              fontWeight: FontWeight.w500,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                )
              : const SizedBox.shrink(),
        ),

        const SizedBox(height: 28),

        TfPressable(
          pressedScale: 0.98,
          enableHaptic: !isVerifying,
          semanticLabel: isVerifying ? 'Verifying email' : 'Verify email',
          onTap: isVerifying ? null : _submit,
          child: Container(
            width: double.infinity,
            height: 52,
            decoration: BoxDecoration(
              color: TfColors.primary,
              borderRadius: BorderRadius.circular(14),
              boxShadow: [
                BoxShadow(
                  color: TfColors.primary.withValues(alpha: isLight ? 0.28 : 0.36),
                  blurRadius: 16,
                  offset: const Offset(0, 6),
                ),
              ],
            ),
            alignment: Alignment.center,
            child: AnimatedSwitcher(
              duration: TfMotionConfig.resolve(context, const Duration(milliseconds: 180)),
              child: isVerifying
                  ? const SizedBox(
                      key: ValueKey('verify-loading'),
                      width: 20,
                      height: 20,
                      child: CircularProgressIndicator(
                        color: Colors.white,
                        strokeWidth: 2.2,
                      ),
                    )
                  : Text(
                      'Verify email',
                      key: const ValueKey('verify-idle'),
                      style: GoogleFonts.inter(
                        fontSize: 15.5,
                        fontWeight: FontWeight.w700,
                        color: Colors.white,
                      ),
                    ),
            ),
          ),
        ),

        const SizedBox(height: 18),

        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            TextButton(
              onPressed: (isVerifying || isResending) ? null : _changeEmail,
              style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
              child: Text(
                'Change email',
                style: GoogleFonts.inter(
                  color: textSecondary,
                  fontSize: 13.5,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
            if (secondsRemaining > 0)
              Flexible(
                child: Text(
                  'Resend code in ${_formatCountdown(secondsRemaining)}',
                  overflow: TextOverflow.ellipsis,
                  style: GoogleFonts.inter(
                    color: textSecondary,
                    fontSize: 13,
                    fontWeight: FontWeight.w500,
                  ),
                ),
              )
            else
              TextButton(
                onPressed: (isVerifying || isResending)
                    ? null
                    : () => widget.controller.resendOtp(),
                style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
                child: Text(
                  isResending ? 'Sending...' : 'Resend code',
                  style: GoogleFonts.inter(
                    color: TfColors.primary,
                    fontSize: 13.5,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
          ],
        ),
      ],
    );
  }
}
