import 'dart:async';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:font_awesome_flutter/font_awesome_flutter.dart';
import 'package:google_fonts/google_fonts.dart';
import '../core/design_system/design_system.dart';
import '../core/motion/app_motion.dart';
import '../services/api_service.dart';
import '../services/google_auth_service.dart';
import 'register_screen.dart';

/// Explicit authentication state machine for [LoginScreen].
enum LoginAuthState {
  idle,
  validating,
  submitting,
  success,
  invalidCredentials,
  networkError,
  generalError,
}

/// 02 / 20 — Premium LoginScreen matching the Tapfolio visual identity.
///
/// Preserves existing email/password login, Google Sign-In, 3-step forgot
/// password OTP flow, session initialization, and security checks.
class LoginScreen extends StatefulWidget {
  final VoidCallback onLoginSuccess;

  /// Optional login callback used by widget tests to deterministically verify
  /// every authentication state without hitting live network endpoints.
  @visibleForTesting
  final Future<Map<String, dynamic>> Function(String email, String password)?
      loginOverride;

  /// Optional post-login resolver override for widget tests.
  @visibleForTesting
  final Future<void> Function()? postLoginOverride;

  const LoginScreen({
    super.key,
    required this.onLoginSuccess,
    @visibleForTesting this.loginOverride,
    @visibleForTesting this.postLoginOverride,
  });

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen>
    with TickerProviderStateMixin {
  static const Color _deepNavy = Color(0xFF07122B);
  static const Color _errorRed = Color(0xFFDC2626);
  static const Color _successGreen = Color(0xFF0D7A54);

  final ApiService _apiService = ApiService();

  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();
  final _emailFocus = FocusNode();
  final _passwordFocus = FocusNode();

  LoginAuthState _authState = LoginAuthState.idle;
  bool _obscurePassword = true;
  bool _emailFocused = false;
  bool _passwordFocused = false;
  bool _emailValid = false;
  String? _emailValidationError;
  String? _passwordError;
  String? _bannerError;
  bool _isGoogleLoading = false;
  bool _entranceStarted = false;

  late final AnimationController _entranceCtrl;
  late final AnimationController _shakeCtrl;
  late final AnimationController _successCtrl;
  late final Animation<double> _shakeOffset;
  late final Animation<double> _successScale;
  late final Animation<double> _successCheckDraw;

  @override
  void initState() {
    super.initState();

    _entranceCtrl = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 560),
    );

    // Password-field-only horizontal shake: 0 -> -6 -> +6 -> -4 -> +4 -> 0 (320ms)
    _shakeCtrl = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 320),
    );
    _shakeOffset = TweenSequence<double>([
      TweenSequenceItem(tween: Tween(begin: 0, end: -6), weight: 18),
      TweenSequenceItem(tween: Tween(begin: -6, end: 6), weight: 22),
      TweenSequenceItem(tween: Tween(begin: 6, end: -4), weight: 22),
      TweenSequenceItem(tween: Tween(begin: -4, end: 4), weight: 20),
      TweenSequenceItem(tween: Tween(begin: 4, end: 0), weight: 18),
    ]).animate(CurvedAnimation(parent: _shakeCtrl, curve: Curves.easeOutCubic));

    // Success checkmark draw (300ms) + settle (150ms) -> 450ms total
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

    _emailFocus.addListener(() {
      if (mounted) setState(() => _emailFocused = _emailFocus.hasFocus);
    });
    _passwordFocus.addListener(() {
      if (mounted) setState(() => _passwordFocused = _passwordFocus.hasFocus);
    });
    _emailController.addListener(_onEmailChanged);
    _passwordController.addListener(_onPasswordChanged);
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
    _entranceCtrl.dispose();
    _shakeCtrl.dispose();
    _successCtrl.dispose();
    _emailFocus.dispose();
    _passwordFocus.dispose();
    _emailController.removeListener(_onEmailChanged);
    _passwordController.removeListener(_onPasswordChanged);
    _emailController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  bool _isValidEmailFormat(String value) {
    final trimmed = value.trim();
    return RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(trimmed);
  }

  void _onEmailChanged() {
    final valid = _isValidEmailFormat(_emailController.text);
    final shouldClear = _emailValidationError != null ||
        _authState == LoginAuthState.invalidCredentials ||
        _authState == LoginAuthState.networkError ||
        _authState == LoginAuthState.generalError;
    if (valid != _emailValid || shouldClear) {
      setState(() {
        _emailValid = valid;
        _emailValidationError = null;
        if (_authState == LoginAuthState.invalidCredentials ||
            _authState == LoginAuthState.networkError ||
            _authState == LoginAuthState.generalError) {
          _authState = LoginAuthState.idle;
          _passwordError = null;
          _bannerError = null;
        }
      });
    }
  }

  void _onPasswordChanged() {
    if (_passwordError != null ||
        _authState == LoginAuthState.invalidCredentials ||
        _authState == LoginAuthState.networkError ||
        _authState == LoginAuthState.generalError) {
      setState(() {
        _passwordError = null;
        _bannerError = null;
        if (_authState == LoginAuthState.invalidCredentials ||
            _authState == LoginAuthState.networkError ||
            _authState == LoginAuthState.generalError) {
          _authState = LoginAuthState.idle;
        }
      });
    }
  }

  bool get _isBusy =>
      _authState == LoginAuthState.submitting ||
      _authState == LoginAuthState.success ||
      _isGoogleLoading;

  bool get _isLight => Theme.of(context).brightness == Brightness.light;
  Color get _textColor => _isLight ? _deepNavy : TfColors.textPrimaryDark;
  Color get _subtitleColor => TfColors.textSecondary(context);
  Color get _cardBorder => TfColors.border(context);

  Future<void> _handlePostLogin() async {
    if (widget.postLoginOverride != null) {
      await widget.postLoginOverride!();
      if (mounted) widget.onLoginSuccess();
      return;
    }
    try {
      await _apiService.initProfile();
      await _apiService.getMe();
    } catch (e) {
      debugPrint('[TRACE-AUTH] Post-login setup warning: ${e.runtimeType}');
    } finally {
      if (mounted) {
        widget.onLoginSuccess();
      }
    }
  }

  Future<void> _playSuccessAndNavigate() async {
    final reduced = TfMotionConfig.isReduced(context);
    setState(() {
      _authState = LoginAuthState.success;
      _passwordError = null;
      _bannerError = null;
    });

    if (!reduced) {
      TfHaptics.success();
      await _successCtrl.forward(from: 0);
    } else {
      _successCtrl.value = 1.0;
    }
    if (!mounted) return;
    await _handlePostLogin();
  }

  void _triggerInvalidCredentials(String message) {
    final reduced = TfMotionConfig.isReduced(context);
    setState(() {
      _authState = LoginAuthState.invalidCredentials;
      _passwordError = message;
      _bannerError = null;
    });
    if (!reduced) {
      TfHaptics.warning();
      _shakeCtrl.forward(from: 0);
    }
    _passwordFocus.requestFocus();
  }

  bool _looksLikeInvalidCredentials(String? rawError, int? statusCode) {
    if (statusCode == 401 || statusCode == 403) return true;
    final lower = (rawError ?? '').toLowerCase();
    return lower.contains('invalid') ||
        lower.contains('incorrect') ||
        lower.contains('wrong password') ||
        lower.contains('unauthorized') ||
        lower.contains('credentials') ||
        lower.contains('password');
  }

  bool _looksLikeNetworkError(Object? error, String? message) {
    if (error is SocketException || error is TimeoutException) return true;
    final lower = (message ?? '').toLowerCase();
    return lower.contains('network') ||
        lower.contains('connection') ||
        lower.contains('socket') ||
        lower.contains('timeout') ||
        lower.contains('unreachable') ||
        lower.contains('failed host lookup') ||
        lower.contains('offline');
  }

  Future<void> _handleEmailLogin() async {
    if (_isBusy) return;

    setState(() {
      _authState = LoginAuthState.validating;
      _emailValidationError = null;
      _passwordError = null;
      _bannerError = null;
    });

    final email = _emailController.text.trim();
    final password = _passwordController.text;

    if (!_isValidEmailFormat(email)) {
      setState(() {
        _authState = LoginAuthState.idle;
        _emailValidationError = 'Please enter a valid email address.';
      });
      _emailFocus.requestFocus();
      return;
    }

    if (password.length < 6) {
      setState(() {
        _authState = LoginAuthState.idle;
        _passwordError = 'Password must be at least 6 characters.';
      });
      _passwordFocus.requestFocus();
      return;
    }

    FocusScope.of(context).unfocus();
    setState(() => _authState = LoginAuthState.submitting);

    try {
      final res = widget.loginOverride != null
          ? await widget.loginOverride!(email, password)
          : await _apiService.login(email, password);

      if (!mounted) return;

      if (res['success'] == true) {
        await _playSuccessAndNavigate();
        return;
      }

      final rawError = res['error']?.toString();
      final statusCode = res['statusCode'] is int ? res['statusCode'] as int : null;

      if (_looksLikeNetworkError(null, rawError)) {
        setState(() {
          _authState = LoginAuthState.networkError;
          _bannerError = 'Connection issue. Please check your internet and try again.';
        });
      } else if (_looksLikeInvalidCredentials(rawError, statusCode)) {
        // Neutral message — never reveals whether an account exists.
        _triggerInvalidCredentials('Incorrect email or password. Please try again.');
      } else {
        setState(() {
          _authState = LoginAuthState.generalError;
          _bannerError = (rawError != null && rawError.isNotEmpty && rawError.length < 120)
              ? rawError
              : 'Unable to sign in right now. Please try again.';
        });
      }
    } catch (e) {
      if (!mounted) return;
      if (_looksLikeNetworkError(e, e.toString())) {
        setState(() {
          _authState = LoginAuthState.networkError;
          _bannerError = 'Connection issue. Please check your internet and try again.';
        });
      } else {
        setState(() {
          _authState = LoginAuthState.generalError;
          _bannerError = 'Unable to sign in right now. Please try again.';
        });
      }
    }
  }

  Future<void> _handleGoogleSignIn() async {
    if (_isBusy) return;
    setState(() {
      _isGoogleLoading = true;
      _authState = LoginAuthState.submitting;
      _bannerError = null;
      _passwordError = null;
    });

    final result = await GoogleAuthService.instance.signInAndAuthenticate(_apiService);
    if (!mounted) return;

    if (result.success) {
      setState(() => _isGoogleLoading = false);
      await _playSuccessAndNavigate();
    } else if (result.isCancelled) {
      setState(() {
        _isGoogleLoading = false;
        _authState = LoginAuthState.idle;
      });
    } else {
      final err = result.error ?? '';
      setState(() {
        _isGoogleLoading = false;
        _authState = _looksLikeNetworkError(null, err)
            ? LoginAuthState.networkError
            : LoginAuthState.generalError;
        _bannerError = err.isNotEmpty ? err : 'Google Sign-In failed. Please try again.';
      });
    }
  }

  Future<void> _handleForgotPassword() async {
    final emailController = TextEditingController(text: _emailController.text);
    final passwordController = TextEditingController();
    final confirmPasswordController = TextEditingController();

    int forgotStep = 1;
    String otpCode = '';
    String? forgotError;
    bool isForgotLoading = false;
    int resendCountdown = 60;
    Timer? countdownTimer;

    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (sheetContext) {
        return StatefulBuilder(
          builder: (sheetContext, setModalState) {
            if (forgotStep == 2 && countdownTimer == null) {
              countdownTimer = Timer.periodic(const Duration(seconds: 1), (timer) {
                if (resendCountdown > 0) {
                  setModalState(() => resendCountdown--);
                } else {
                  timer.cancel();
                }
              });
            }

            return Padding(
              padding: EdgeInsets.only(
                bottom: MediaQuery.of(sheetContext).viewInsets.bottom,
              ),
              child: Container(
                decoration: BoxDecoration(
                  color: _isLight ? Colors.white : const Color(0xFF14171E),
                  borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
                  border: Border.all(color: _cardBorder),
                ),
                padding: const EdgeInsets.all(24),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Center(
                      child: Container(
                        width: 38,
                        height: 4,
                        margin: const EdgeInsets.only(bottom: 16),
                        decoration: BoxDecoration(
                          color: TfColors.borderStrong(sheetContext),
                          borderRadius: TfRadius.pillAll,
                        ),
                      ),
                    ),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(
                          forgotStep == 1
                              ? 'Reset Password'
                              : forgotStep == 2
                                  ? 'Verify Reset Code'
                                  : forgotStep == 3
                                      ? 'Choose New Password'
                                      : 'Password Reset',
                          style: GoogleFonts.inter(
                            fontSize: 20,
                            fontWeight: FontWeight.w700,
                            color: _textColor,
                          ),
                        ),
                        IconButton(
                          icon: Icon(Icons.close, color: _subtitleColor),
                          onPressed: () {
                            countdownTimer?.cancel();
                            Navigator.pop(sheetContext);
                          },
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),

                    if (forgotError != null) ...[
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                        margin: const EdgeInsets.only(bottom: 16),
                        decoration: BoxDecoration(
                          color: _errorRed.withValues(alpha: 0.08),
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(color: _errorRed.withValues(alpha: 0.2)),
                        ),
                        child: Text(
                          forgotError!,
                          style: GoogleFonts.inter(color: _errorRed, fontSize: 13),
                          textAlign: TextAlign.center,
                        ),
                      ),
                    ],

                    if (forgotStep == 1) ...[
                      Text(
                        'Enter the email address associated with your account to receive a reset code.',
                        style: GoogleFonts.inter(color: _subtitleColor, fontSize: 13),
                      ),
                      const SizedBox(height: 16),
                      _buildModalTextField(
                        controller: emailController,
                        label: 'Email Address',
                        icon: Icons.email_outlined,
                      ),
                      const SizedBox(height: 16),
                      SizedBox(
                        width: double.infinity,
                        height: 48,
                        child: ElevatedButton(
                          style: ElevatedButton.styleFrom(
                            backgroundColor: TfColors.primary,
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(12),
                            ),
                          ),
                          onPressed: isForgotLoading
                              ? null
                              : () async {
                                  final emailVal = emailController.text.trim();
                                  if (!_isValidEmailFormat(emailVal)) {
                                    setModalState(() {
                                      forgotError = 'Please enter a valid email address.';
                                    });
                                    return;
                                  }
                                  setModalState(() {
                                    isForgotLoading = true;
                                    forgotError = null;
                                  });
                                  final res = await _apiService.forgotSendOtp(emailVal);
                                  setModalState(() => isForgotLoading = false);
                                  if (res['success'] == true) {
                                    setModalState(() => forgotStep = 2);
                                  } else {
                                    setModalState(() => forgotError = res['error']);
                                  }
                                },
                          child: isForgotLoading
                              ? const SizedBox(
                                  width: 20,
                                  height: 20,
                                  child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2),
                                )
                              : Text(
                                  'Send Reset Code',
                                  style: GoogleFonts.inter(fontWeight: FontWeight.w700, color: Colors.white),
                                ),
                        ),
                      ),
                    ],

                    if (forgotStep == 2) ...[
                      Text(
                        'Enter the 6-digit reset code sent to:',
                        style: GoogleFonts.inter(color: _subtitleColor, fontSize: 13),
                      ),
                      Text(
                        emailController.text.trim(),
                        style: GoogleFonts.inter(
                          color: TfColors.primary,
                          fontWeight: FontWeight.w700,
                          fontSize: 14,
                        ),
                      ),
                      const SizedBox(height: 16),
                      Container(
                        decoration: BoxDecoration(
                          color: _isLight ? const Color(0xFFF4F7FC) : Colors.white.withValues(alpha: 0.04),
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: _cardBorder),
                        ),
                        child: TextField(
                          keyboardType: TextInputType.number,
                          style: GoogleFonts.inter(color: _textColor, letterSpacing: 8, fontSize: 18),
                          textAlign: TextAlign.center,
                          maxLength: 6,
                          decoration: InputDecoration(
                            hintText: '000000',
                            hintStyle: GoogleFonts.inter(
                              color: _subtitleColor.withValues(alpha: 0.35),
                              letterSpacing: 8,
                            ),
                            counterText: '',
                            border: InputBorder.none,
                            contentPadding: const EdgeInsets.symmetric(vertical: 14),
                          ),
                          onChanged: (val) => otpCode = val.trim(),
                        ),
                      ),
                      const SizedBox(height: 20),
                      SizedBox(
                        width: double.infinity,
                        height: 48,
                        child: ElevatedButton(
                          style: ElevatedButton.styleFrom(
                            backgroundColor: TfColors.primary,
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(12),
                            ),
                          ),
                          onPressed: isForgotLoading
                              ? null
                              : () async {
                                  if (otpCode.length != 6) {
                                    setModalState(() => forgotError = 'Please enter all 6 digits.');
                                    return;
                                  }
                                  setModalState(() {
                                    isForgotLoading = true;
                                    forgotError = null;
                                  });
                                  final res = await _apiService.forgotVerifyOtp(
                                    emailController.text.trim(),
                                    otpCode,
                                  );
                                  setModalState(() => isForgotLoading = false);
                                  if (res['success'] == true) {
                                    countdownTimer?.cancel();
                                    setModalState(() => forgotStep = 3);
                                  } else {
                                    setModalState(() => forgotError = res['error']);
                                  }
                                },
                          child: isForgotLoading
                              ? const SizedBox(
                                  width: 20,
                                  height: 20,
                                  child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2),
                                )
                              : Text(
                                  'Verify Code',
                                  style: GoogleFonts.inter(fontWeight: FontWeight.w700, color: Colors.white),
                                ),
                        ),
                      ),
                      const SizedBox(height: 14),
                      Center(
                        child: resendCountdown > 0
                            ? Text(
                                'Resend code in $resendCountdown seconds',
                                style: GoogleFonts.inter(color: _subtitleColor, fontSize: 12),
                              )
                            : TextButton(
                                onPressed: () async {
                                  setModalState(() {
                                    resendCountdown = 60;
                                    forgotError = null;
                                  });
                                  countdownTimer?.cancel();
                                  countdownTimer = null;
                                  final res = await _apiService.forgotSendOtp(emailController.text.trim());
                                  if (res['success'] != true) {
                                    setModalState(() {
                                      forgotError = res['error'] ?? 'Failed to resend code.';
                                    });
                                  }
                                },
                                child: Text(
                                  'Resend Reset Code',
                                  style: GoogleFonts.inter(
                                    color: TfColors.primary,
                                    fontWeight: FontWeight.w700,
                                    fontSize: 12.5,
                                  ),
                                ),
                              ),
                      ),
                    ],

                    if (forgotStep == 3) ...[
                      Text(
                        'Enter a secure new password for your account.',
                        style: GoogleFonts.inter(color: _subtitleColor, fontSize: 13),
                      ),
                      const SizedBox(height: 16),
                      _buildModalTextField(
                        controller: passwordController,
                        label: 'New Password',
                        icon: Icons.lock_outline,
                        obscureText: true,
                      ),
                      _buildModalTextField(
                        controller: confirmPasswordController,
                        label: 'Confirm Password',
                        icon: Icons.lock_clock_outlined,
                        obscureText: true,
                      ),
                      const SizedBox(height: 16),
                      SizedBox(
                        width: double.infinity,
                        height: 48,
                        child: ElevatedButton(
                          style: ElevatedButton.styleFrom(
                            backgroundColor: TfColors.primary,
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(12),
                            ),
                          ),
                          onPressed: isForgotLoading
                              ? null
                              : () async {
                                  final pass = passwordController.text;
                                  final conf = confirmPasswordController.text;
                                  if (pass.length < 6) {
                                    setModalState(() => forgotError = 'Password must be 6+ characters.');
                                    return;
                                  }
                                  if (pass != conf) {
                                    setModalState(() => forgotError = 'Passwords do not match.');
                                    return;
                                  }
                                  setModalState(() {
                                    isForgotLoading = true;
                                    forgotError = null;
                                  });
                                  final res = await _apiService.forgotReset(
                                    emailController.text.trim(),
                                    pass,
                                  );
                                  setModalState(() => isForgotLoading = false);
                                  if (res['success'] == true) {
                                    setModalState(() => forgotStep = 4);
                                  } else {
                                    setModalState(() => forgotError = res['error']);
                                  }
                                },
                          child: isForgotLoading
                              ? const SizedBox(
                                  width: 20,
                                  height: 20,
                                  child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2),
                                )
                              : Text(
                                  'Reset Password',
                                  style: GoogleFonts.inter(fontWeight: FontWeight.w700, color: Colors.white),
                                ),
                        ),
                      ),
                    ],

                    if (forgotStep == 4) ...[
                      const Center(
                        child: Padding(
                          padding: EdgeInsets.symmetric(vertical: 16),
                          child: TfSuccessCheck(size: 60, color: _successGreen),
                        ),
                      ),
                      Center(
                        child: Text(
                          'Your password has been reset. You can now sign in with your new password.',
                          style: GoogleFonts.inter(color: _textColor, fontSize: 14),
                          textAlign: TextAlign.center,
                        ),
                      ),
                      const SizedBox(height: 24),
                      SizedBox(
                        width: double.infinity,
                        height: 48,
                        child: ElevatedButton(
                          style: ElevatedButton.styleFrom(
                            backgroundColor: TfColors.primary,
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(12),
                            ),
                          ),
                          onPressed: () => Navigator.pop(sheetContext),
                          child: Text(
                            'Done',
                            style: GoogleFonts.inter(fontWeight: FontWeight.w700, color: Colors.white),
                          ),
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            );
          },
        );
      },
    );
    countdownTimer?.cancel();
  }

  Widget _buildModalTextField({
    required TextEditingController controller,
    required String label,
    required IconData icon,
    bool obscureText = false,
  }) {
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      decoration: BoxDecoration(
        color: _isLight ? const Color(0xFFF4F7FC) : Colors.white.withValues(alpha: 0.05),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: _cardBorder),
      ),
      child: TextField(
        controller: controller,
        obscureText: obscureText,
        style: GoogleFonts.inter(color: _textColor),
        decoration: InputDecoration(
          labelText: label,
          labelStyle: GoogleFonts.inter(color: _subtitleColor),
          prefixIcon: Icon(icon, color: TfColors.primary),
          border: InputBorder.none,
          contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
        ),
      ),
    );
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
          out = Transform.translate(
            offset: Offset(0, slideY * (1 - t)),
            child: out,
          );
        }
        if (scaleFrom != 1.0) {
          out = Transform.scale(
            scale: scaleFrom + (1.0 - scaleFrom) * t,
            child: out,
          );
        }
        return out;
      },
      child: child,
    );
  }

  Widget _buildInputField({
    required TextEditingController controller,
    required FocusNode focusNode,
    required String label,
    required IconData icon,
    required bool isFocused,
    required bool hasError,
    bool obscureText = false,
    TextInputType keyboardType = TextInputType.text,
    TextInputAction textInputAction = TextInputAction.next,
    Iterable<String>? autofillHints,
    ValueChanged<String>? onSubmitted,
    Widget? suffixIcon,
  }) {
    final borderColor = hasError
        ? _errorRed
        : isFocused
            ? TfColors.primary
            : (_isLight ? const Color(0xFFE4E9F2) : const Color(0xFF232833));
    final fillColor = _isLight
        ? (isFocused ? Colors.white : const Color(0xFFF4F7FC))
        : const Color(0xFF14171E);

    return AnimatedContainer(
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
        enabled: _authState != LoginAuthState.success,
        obscureText: obscureText,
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
    );
  }

  Widget _buildInlineError(String? message) {
    final visible = message != null && message.isNotEmpty;
    return AnimatedSize(
      duration: TfMotionConfig.resolve(context, TfMotionDurations.standard),
      curve: TfMotionCurves.enter,
      alignment: Alignment.topLeft,
      child: visible
          ? Padding(
              padding: const EdgeInsets.only(top: 8, left: 4),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  TweenAnimationBuilder<double>(
                    tween: Tween(begin: 0.7, end: 1.0),
                    duration: TfMotionConfig.resolve(context, TfMotionDurations.micro),
                    curve: TfMotionCurves.peakSettle,
                    builder: (_, s, child) => Transform.scale(scale: s, child: child),
                    child: const Icon(
                      Icons.error_rounded,
                      size: 16,
                      color: _errorRed,
                    ),
                  ),
                  const SizedBox(width: 6),
                  Expanded(
                    child: Text(
                      message,
                      style: GoogleFonts.inter(
                        color: _errorRed,
                        fontSize: 12.5,
                        fontWeight: FontWeight.w500,
                        height: 1.35,
                      ),
                    ),
                  ),
                ],
              ),
            )
          : const SizedBox.shrink(),
    );
  }

  Widget _buildSignInButton() {
    final isSubmitting = _authState == LoginAuthState.submitting && !_isGoogleLoading;
    final isSuccess = _authState == LoginAuthState.success;
    final bgColor = isSuccess ? _successGreen : TfColors.primary;

    return TfPressable(
      pressedScale: 0.98,
      enableHaptic: !_isBusy,
      semanticLabel: isSuccess
          ? 'Sign in successful'
          : isSubmitting
              ? 'Signing in'
              : 'Sign In',
      onTap: _isBusy ? null : _handleEmailLogin,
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
          switchInCurve: TfMotionCurves.enter,
          switchOutCurve: TfMotionCurves.exit,
          child: isSuccess
              ? AnimatedBuilder(
                  key: const ValueKey('btn-success'),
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
                            painter: _ButtonCheckPainter(
                              progress: _successCheckDraw.value,
                            ),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Text(
                          'Signed In',
                          style: GoogleFonts.inter(
                            fontSize: 15,
                            fontWeight: FontWeight.w700,
                            color: Colors.white,
                          ),
                        ),
                      ],
                    ),
                  ),
                )
              : isSubmitting
                  ? const SizedBox(
                      key: ValueKey('btn-loading'),
                      width: 20,
                      height: 20,
                      child: CircularProgressIndicator(
                        color: Colors.white,
                        strokeWidth: 2.2,
                      ),
                    )
                  : Row(
                      key: const ValueKey('btn-idle'),
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const Icon(Icons.arrow_forward_rounded, color: Colors.white, size: 18),
                        const SizedBox(width: 8),
                        Text(
                          'Sign In',
                          style: GoogleFonts.inter(
                            fontSize: 15.5,
                            fontWeight: FontWeight.w700,
                            color: Colors.white,
                            letterSpacing: -0.1,
                          ),
                        ),
                      ],
                    ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final isLight = _isLight;
    final sheetBg = isLight ? Colors.white : const Color(0xFF14171E);
    final isPasswordInvalid = _authState == LoginAuthState.invalidCredentials || _passwordError != null;
    final isEmailInvalid = _emailValidationError != null;

    return Scaffold(
      backgroundColor: isLight ? const Color(0xFFEEF4FF) : const Color(0xFF0C0E12),
      body: Stack(
        fit: StackFit.expand,
        children: [
          // Soft atmospheric alpine header backdrop continuing from SplashScreen
          CustomPaint(
            painter: _LoginHeaderBackdropPainter(isLight: isLight),
          ),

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
                        // Top bar with right-aligned Sign Up link
                        Padding(
                          padding: const EdgeInsets.fromLTRB(20, 8, 12, 0),
                          child: Row(
                            mainAxisAlignment: MainAxisAlignment.end,
                            children: [
                              Flexible(
                                child: _entranceStage(
                                  start: 0.35,
                                  end: 0.90,
                                  slideY: 0,
                                  child: TextButton(
                                    onPressed: _isBusy
                                        ? null
                                        : () {
                                            TfMotionNav.push(
                                              context,
                                              RegisterScreen(onLoginSuccess: widget.onLoginSuccess),
                                            );
                                          },
                                    child: FittedBox(
                                      fit: BoxFit.scaleDown,
                                      child: RichText(
                                        maxLines: 1,
                                        text: TextSpan(
                                          style: GoogleFonts.inter(
                                            fontSize: 13,
                                            color: _subtitleColor,
                                          ),
                                          children: [
                                            const TextSpan(text: 'No account? '),
                                            TextSpan(
                                              text: 'Sign Up →',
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
                                ),
                              ),
                            ],
                          ),
                        ),

                          // Compact centered brand header
                          SizedBox(height: compact ? 8 : 14),
                          _entranceStage(
                            start: 0.0,
                            end: 0.55,
                            slideY: 0,
                            scaleFrom: 0.96,
                            child: Column(
                              children: [
                                Image.asset(
                                  'assets/logo.png',
                                  width: compact ? 52 : 64,
                                  height: compact ? 52 : 64,
                                  fit: BoxFit.contain,
                                  filterQuality: FilterQuality.high,
                                  errorBuilder: (_, _, _) => Container(
                                    width: compact ? 48 : 56,
                                    height: compact ? 48 : 56,
                                    alignment: Alignment.center,
                                    decoration: BoxDecoration(
                                      color: TfColors.primary,
                                      borderRadius: BorderRadius.circular(14),
                                    ),
                                    child: Text(
                                      'T',
                                      style: GoogleFonts.inter(
                                        color: Colors.white,
                                        fontWeight: FontWeight.w800,
                                        fontSize: 26,
                                      ),
                                    ),
                                  ),
                                ),
                                const SizedBox(height: 8),
                                Text(
                                  'Tapfolio',
                                  style: GoogleFonts.inter(
                                    fontSize: compact ? 26 : 31,
                                    fontWeight: FontWeight.w700,
                                    color: _textColor,
                                    letterSpacing: -0.8,
                                    height: 1.08,
                                  ),
                                ),
                                const SizedBox(height: 4),
                                Text(
                                  'Your digital identity,\neverywhere.',
                                  textAlign: TextAlign.center,
                                  style: GoogleFonts.inter(
                                    fontSize: 13.5,
                                    color: _subtitleColor,
                                    height: 1.32,
                                  ),
                                ),
                              ],
                            ),
                          ),

                          SizedBox(height: compact ? 18 : 26),

                          // Rounded white auth surface filling cleanly without IntrinsicHeight overflow
                          Container(
                            width: double.infinity,
                            constraints: BoxConstraints(
                              minHeight: (constraints.maxHeight * 0.62).clamp(400.0, 720.0),
                            ),
                            padding: EdgeInsets.fromLTRB(
                              24,
                              compact ? 22 : 28,
                              24,
                              MediaQuery.paddingOf(context).bottom + 24,
                            ),
                              decoration: BoxDecoration(
                                color: sheetBg,
                                borderRadius: const BorderRadius.vertical(
                                  top: Radius.circular(28),
                                ),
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
                              child: AutofillGroup(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    // Heading
                                    _entranceStage(
                                      start: 0.08,
                                      end: 0.62,
                                      slideY: 12,
                                      child: Column(
                                        crossAxisAlignment: CrossAxisAlignment.start,
                                        children: [
                                          Text(
                                            'Welcome Back',
                                            style: GoogleFonts.inter(
                                              fontSize: 24,
                                              fontWeight: FontWeight.w800,
                                              color: _textColor,
                                              letterSpacing: -0.5,
                                            ),
                                          ),
                                          const SizedBox(height: 4),
                                          Text(
                                            'Sign in to continue your journey',
                                            style: GoogleFonts.inter(
                                              fontSize: 13.5,
                                              color: _subtitleColor,
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),

                                    const SizedBox(height: 22),

                                    // Calm inline network/general error banner (no shake)
                                    AnimatedSize(
                                      duration: TfMotionConfig.resolve(context, TfMotionDurations.standard),
                                      curve: TfMotionCurves.enter,
                                      child: _bannerError != null
                                          ? Container(
                                              width: double.infinity,
                                              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
                                              margin: const EdgeInsets.only(bottom: 16),
                                              decoration: BoxDecoration(
                                                color: _authState == LoginAuthState.networkError
                                                    ? const Color(0xFFFFFBEB)
                                                    : _errorRed.withValues(alpha: 0.07),
                                                borderRadius: BorderRadius.circular(12),
                                                border: Border.all(
                                                  color: _authState == LoginAuthState.networkError
                                                      ? const Color(0xFFF59E0B).withValues(alpha: 0.35)
                                                      : _errorRed.withValues(alpha: 0.22),
                                                ),
                                              ),
                                              child: Row(
                                                children: [
                                                  Icon(
                                                    _authState == LoginAuthState.networkError
                                                        ? Icons.wifi_off_rounded
                                                        : Icons.error_outline_rounded,
                                                    size: 18,
                                                    color: _authState == LoginAuthState.networkError
                                                        ? const Color(0xFFB45309)
                                                        : _errorRed,
                                                  ),
                                                  const SizedBox(width: 10),
                                                  Expanded(
                                                    child: Text(
                                                      _bannerError!,
                                                      style: GoogleFonts.inter(
                                                        fontSize: 12.5,
                                                        fontWeight: FontWeight.w500,
                                                        color: _authState == LoginAuthState.networkError
                                                            ? const Color(0xFF92400E)
                                                            : _errorRed,
                                                      ),
                                                    ),
                                                  ),
                                                ],
                                              ),
                                            )
                                          : const SizedBox.shrink(),
                                    ),

                                    // Email field
                                    _entranceStage(
                                      start: 0.16,
                                      end: 0.72,
                                      slideY: 12,
                                      child: Column(
                                        crossAxisAlignment: CrossAxisAlignment.start,
                                        children: [
                                          _buildInputField(
                                            controller: _emailController,
                                            focusNode: _emailFocus,
                                            label: 'Email Address',
                                            icon: Icons.email_outlined,
                                            isFocused: _emailFocused,
                                            hasError: isEmailInvalid,
                                            keyboardType: TextInputType.emailAddress,
                                            textInputAction: TextInputAction.next,
                                            autofillHints: const [AutofillHints.email],
                                            onSubmitted: (_) => _passwordFocus.requestFocus(),
                                            suffixIcon: AnimatedSwitcher(
                                              duration: TfMotionConfig.resolve(context, TfMotionDurations.micro),
                                              transitionBuilder: (c, a) => ScaleTransition(scale: a, child: c),
                                              child: _emailValid
                                                  ? const Icon(
                                                      Icons.check_circle_rounded,
                                                      key: ValueKey('email-ok'),
                                                      color: TfColors.successDot,
                                                      size: 20,
                                                    )
                                                  : const SizedBox.shrink(key: ValueKey('email-empty')),
                                            ),
                                          ),
                                          _buildInlineError(_emailValidationError),
                                        ],
                                      ),
                                    ),

                                    const SizedBox(height: 14),

                                    // Password field (with isolated horizontal shake on invalidCredentials)
                                    _entranceStage(
                                      start: 0.24,
                                      end: 0.80,
                                      slideY: 12,
                                      child: Column(
                                        crossAxisAlignment: CrossAxisAlignment.start,
                                        children: [
                                          AnimatedBuilder(
                                            animation: _shakeOffset,
                                            builder: (_, child) => Transform.translate(
                                              offset: Offset(
                                                TfMotionConfig.isReduced(context) ? 0 : _shakeOffset.value,
                                                0,
                                              ),
                                              child: child,
                                            ),
                                            child: _buildInputField(
                                              controller: _passwordController,
                                              focusNode: _passwordFocus,
                                              label: 'Password',
                                              icon: Icons.lock_outline_rounded,
                                              isFocused: _passwordFocused,
                                              hasError: isPasswordInvalid,
                                              obscureText: _obscurePassword,
                                              textInputAction: TextInputAction.done,
                                              autofillHints: const [AutofillHints.password],
                                              onSubmitted: (_) => _handleEmailLogin(),
                                              suffixIcon: IconButton(
                                                tooltip: _obscurePassword ? 'Show password' : 'Hide password',
                                                onPressed: () {
                                                  TfHaptics.select();
                                                  setState(() => _obscurePassword = !_obscurePassword);
                                                },
                                                icon: AnimatedSwitcher(
                                                  duration: TfMotionConfig.resolve(context, TfMotionDurations.micro),
                                                  transitionBuilder: (c, a) => FadeTransition(
                                                    opacity: a,
                                                    child: ScaleTransition(scale: a, child: c),
                                                  ),
                                                  child: Icon(
                                                    _obscurePassword
                                                        ? Icons.visibility_off_outlined
                                                        : Icons.visibility_outlined,
                                                    key: ValueKey(_obscurePassword),
                                                    color: isPasswordInvalid ? _errorRed : _subtitleColor,
                                                    size: 20,
                                                  ),
                                                ),
                                              ),
                                            ),
                                          ),
                                          _buildInlineError(_passwordError),
                                        ],
                                      ),
                                    ),

                                    const SizedBox(height: 10),

                                    // Forgot Password right-aligned (existing supported action)
                                    Align(
                                      alignment: Alignment.centerRight,
                                      child: TextButton(
                                        onPressed: _isBusy ? null : _handleForgotPassword,
                                        style: TextButton.styleFrom(
                                          padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 6),
                                          minimumSize: const Size(48, 36),
                                        ),
                                        child: Text(
                                          'Forgot Password?',
                                          style: GoogleFonts.inter(
                                            color: TfColors.primary,
                                            fontWeight: FontWeight.w600,
                                            fontSize: 13,
                                          ),
                                        ),
                                      ),
                                    ),

                                    const SizedBox(height: 14),

                                    // Primary Sign In Button with Idle -> Submitting -> Success state machine
                                    _entranceStage(
                                      start: 0.30,
                                      end: 0.88,
                                      slideY: 8,
                                      scaleFrom: 0.98,
                                      child: _buildSignInButton(),
                                    ),

                                    const SizedBox(height: 22),

                                    // Supporting OAuth divider + real Google Sign-In only
                                    _entranceStage(
                                      start: 0.38,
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
                                          const SizedBox(height: 16),

                                          TfPressable(
                                            pressedScale: TfMotionMetrics.pressScaleButton,
                                            semanticLabel: 'Continue with Google',
                                            onTap: _isBusy ? null : _handleGoogleSignIn,
                                            child: Container(
                                              width: double.infinity,
                                              height: 50,
                                              decoration: BoxDecoration(
                                                color: isLight ? const Color(0xFFF4F7FC) : Colors.white.withValues(alpha: 0.06),
                                                borderRadius: BorderRadius.circular(14),
                                                border: Border.all(color: _cardBorder),
                                              ),
                                              child: Center(
                                                child: _isGoogleLoading
                                                    ? const SizedBox(
                                                        width: 18,
                                                        height: 18,
                                                        child: CircularProgressIndicator(
                                                          strokeWidth: 2,
                                                          color: TfColors.primary,
                                                        ),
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
                                          ),

                                          const SizedBox(height: 18),

                                          // Subtle calm security assurance chip
                                          Container(
                                            width: double.infinity,
                                            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                                            decoration: BoxDecoration(
                                              color: isLight ? const Color(0xFFF4F7FC) : Colors.white.withValues(alpha: 0.04),
                                              borderRadius: BorderRadius.circular(12),
                                            ),
                                            child: Row(
                                              mainAxisAlignment: MainAxisAlignment.center,
                                              children: [
                                                const Icon(
                                                  Icons.shield_outlined,
                                                  size: 15,
                                                  color: TfColors.primary,
                                                ),
                                                const SizedBox(width: 7),
                                                Flexible(
                                                  child: Text(
                                                    'Your data is secure with Tapfolio',
                                                    overflow: TextOverflow.ellipsis,
                                                    style: GoogleFonts.inter(
                                                      fontSize: 12,
                                                      fontWeight: FontWeight.w500,
                                                      color: _subtitleColor,
                                                    ),
                                                  ),
                                                ),
                                              ],
                                            ),
                                          ),
                                        ],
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
              },
            ),
          ),
        ],
      ),
    );
  }
}

/// Lightweight checkmark stroke painter for the Sign In button success state.
class _ButtonCheckPainter extends CustomPainter {
  final double progress;
  const _ButtonCheckPainter({required this.progress});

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
  bool shouldRepaint(covariant _ButtonCheckPainter oldDelegate) =>
      oldDelegate.progress != progress;
}

/// Minimal ice-blue + alpine ridge backdrop matching the 01/20 SplashScreen.
class _LoginHeaderBackdropPainter extends CustomPainter {
  final bool isLight;
  const _LoginHeaderBackdropPainter({required this.isLight});

  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width;
    final h = size.height;

    canvas.drawRect(
      Offset.zero & size,
      Paint()
        ..shader = LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: isLight
              ? const [
                  Color(0xFFFFFFFF),
                  Color(0xFFF3F7FF),
                  Color(0xFFE3ECFF),
                ]
              : const [
                  Color(0xFF0C0E12),
                  Color(0xFF10172A),
                  Color(0xFF0C0E12),
                ],
        ).createShader(Offset.zero & size),
    );

    // Subtle soft arc at top-right
    canvas.drawCircle(
      Offset(w * 0.96, -h * 0.04),
      w * 0.42,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.2
        ..color = isLight
            ? Colors.white.withValues(alpha: 0.78)
            : Colors.white.withValues(alpha: 0.08),
    );

    // Soft distant alpine ridge peeking above the white auth sheet
    final ridge = Path()
      ..moveTo(0, h * 0.40)
      ..lineTo(w * 0.28, h * 0.34)
      ..lineTo(w * 0.45, h * 0.36)
      ..lineTo(w * 0.78, h * 0.24)
      ..lineTo(w, h * 0.29)
      ..lineTo(w, h * 0.55)
      ..lineTo(0, h * 0.55)
      ..close();

    canvas.drawPath(
      ridge,
      Paint()
        ..shader = LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: isLight
              ? [
                  const Color(0xFF5A74A0).withValues(alpha: 0.30),
                  const Color(0xFFEEF4FF).withValues(alpha: 0.05),
                ]
              : [
                  const Color(0xFF1E293B).withValues(alpha: 0.45),
                  Colors.transparent,
                ],
        ).createShader(Rect.fromLTWH(0, h * 0.22, w, h * 0.33)),
    );

    // Subtle sunlit peak facet
    final facet = Path()
      ..moveTo(w * 0.78, h * 0.24)
      ..lineTo(w * 0.62, h * 0.34)
      ..lineTo(w * 0.74, h * 0.31)
      ..close();
    canvas.drawPath(
      facet,
      Paint()
        ..color = isLight
            ? Colors.white.withValues(alpha: 0.52)
            : const Color(0xFF93C5FD).withValues(alpha: 0.10),
    );
  }

  @override
  bool shouldRepaint(covariant _LoginHeaderBackdropPainter oldDelegate) =>
      oldDelegate.isLight != isLight;
}
