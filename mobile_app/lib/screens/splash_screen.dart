import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:google_fonts/google_fonts.dart';
import '../core/design_system/design_system.dart';
import '../core/motion/app_motion.dart';

/// 01 / 20 — Premium cinematic launch experience for Tapfolio.
///
/// Visual direction:
/// - Clean white & soft ice-blue atmospheric canvas with translucent glass arc
///   at top-right, sweeping cobalt ribbon waves, and minimal layered alpine
///   silhouette fading into cool mist at the bottom (rendered procedurally —
///   zero extra asset decoding overhead at startup).
/// - Official `assets/logo.png` focal mark, deep-navy `Tapfolio` wordmark,
///   `A Tap that\ncarries your story.` tagline, and `CONNECT · SHARE · GROW`.
/// - Staggered, restrained motion honoring `MediaQuery.disableAnimationsOf`.
/// - Subtle indeterminate progress indicator shown only while initialization
///   is genuinely running — never fake percentages or long forced delays.
class SplashScreen extends StatefulWidget {
  final VoidCallback onComplete;

  /// Optional live flag from app root indicating whether auth/session init
  /// is still running. Never triggers fake progress.
  final bool isInitializing;

  const SplashScreen({
    super.key,
    required this.onComplete,
    this.isInitializing = false,
  });

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen>
    with TickerProviderStateMixin {
  static const Color _deepNavy = Color(0xFF07122B);
  static const Color _taglineSlate = Color(0xFF334155);
  static const Color _footerSlate = Color(0xFF52607A);

  late final AnimationController _entranceCtrl;
  late final AnimationController _ambientCtrl;
  late final AnimationController _loaderCtrl;

  // Staggered entrance tracks
  late final Animation<double> _logoOpacity;
  late final Animation<double> _logoScale;
  late final Animation<double> _wordmarkOpacity;
  late final Animation<double> _wordmarkOffset;
  late final Animation<double> _taglineOpacity;
  late final Animation<double> _taglineOffset;
  late final Animation<double> _footerOpacity;

  bool _minRevealElapsed = false;
  bool _hasCompleted = false;
  bool _showIndeterminateBar = false;
  bool _initialized = false;
  Timer? _minTimer;
  Timer? _maxWaitTimer;
  Timer? _loaderDelayTimer;

  @override
  void initState() {
    super.initState();

    _entranceCtrl = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 700),
    );

    _ambientCtrl = AnimationController(
      vsync: this,
      duration: const Duration(seconds: 7),
    );

    _loaderCtrl = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1200),
    );

    // Logo reveal: 0..595ms, scale 0.94 -> 1.0, opacity 0 -> 1
    _logoOpacity = CurvedAnimation(
      parent: _entranceCtrl,
      curve: const Interval(0.0, 0.72, curve: Curves.easeOutCubic),
    );
    _logoScale = Tween<double>(begin: 0.94, end: 1.0).animate(
      CurvedAnimation(
        parent: _entranceCtrl,
        curve: const Interval(0.0, 0.85, curve: Curves.easeOutCubic),
      ),
    );

    // Wordmark reveal: ~98..546ms, +12px -> 0px upward glide
    _wordmarkOpacity = CurvedAnimation(
      parent: _entranceCtrl,
      curve: const Interval(0.14, 0.78, curve: Curves.easeOutCubic),
    );
    _wordmarkOffset = Tween<double>(begin: 12.0, end: 0.0).animate(
      CurvedAnimation(
        parent: _entranceCtrl,
        curve: const Interval(0.14, 0.78, curve: Curves.easeOutCubic),
      ),
    );

    // Tagline reveal: ~196..602ms, +10px -> 0px upward glide
    _taglineOpacity = CurvedAnimation(
      parent: _entranceCtrl,
      curve: const Interval(0.28, 0.86, curve: Curves.easeOutCubic),
    );
    _taglineOffset = Tween<double>(begin: 10.0, end: 0.0).animate(
      CurvedAnimation(
        parent: _entranceCtrl,
        curve: const Interval(0.28, 0.86, curve: Curves.easeOutCubic),
      ),
    );

    // Footer reveal: ~266..700ms
    _footerOpacity = CurvedAnimation(
      parent: _entranceCtrl,
      curve: const Interval(0.38, 1.0, curve: Curves.easeOutCubic),
    );
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final reduced = TfMotionConfig.isReduced(context);

    if (!_initialized) {
      _initialized = true;
      if (reduced) {
        _entranceCtrl.value = 1.0;
        _minRevealElapsed = true;
        _showIndeterminateBar = widget.isInitializing;
        WidgetsBinding.instance.addPostFrameCallback((_) {
          _maybeComplete();
        });
      } else {
        _entranceCtrl.forward();
        _ambientCtrl.repeat(reverse: true);
        _minTimer = Timer(const Duration(milliseconds: 680), () {
          if (!mounted) return;
          _minRevealElapsed = true;
          _maybeComplete();
        });
        // Hard safety ceiling: never let slow network init trap the user on SplashScreen.
        _maxWaitTimer = Timer(const Duration(milliseconds: 1600), () {
          if (!mounted || _hasCompleted) return;
          _minRevealElapsed = true;
          _forceComplete();
        });
        // Show indeterminate loading bar only if init takes noticeable time.
        _loaderDelayTimer = Timer(const Duration(milliseconds: 300), () {
          if (!mounted || !widget.isInitializing) return;
          setState(() => _showIndeterminateBar = true);
          _loaderCtrl.repeat();
        });
      }
      return;
    }

    if (reduced) {
      _ambientCtrl.stop();
      _loaderCtrl.stop();
    } else {
      if (!_ambientCtrl.isAnimating && !_hasCompleted) {
        _ambientCtrl.repeat(reverse: true);
      }
      if (_showIndeterminateBar && widget.isInitializing && !_loaderCtrl.isAnimating) {
        _loaderCtrl.repeat();
      }
    }
  }

  @override
  void didUpdateWidget(covariant SplashScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.isInitializing && !widget.isInitializing) {
      _loaderCtrl.stop();
      if (mounted && _showIndeterminateBar) {
        setState(() => _showIndeterminateBar = false);
      }
      _maybeComplete();
    } else if (!oldWidget.isInitializing && widget.isInitializing) {
      if (!TfMotionConfig.isReduced(context)) {
        setState(() => _showIndeterminateBar = true);
        _loaderCtrl.repeat();
      }
    }
  }

  void _maybeComplete() {
    if (_hasCompleted || !mounted) return;
    if (_minRevealElapsed && !widget.isInitializing) {
      _forceComplete();
    }
  }

  void _forceComplete() {
    if (_hasCompleted || !mounted) return;
    _hasCompleted = true;
    _minTimer?.cancel();
    _maxWaitTimer?.cancel();
    _loaderDelayTimer?.cancel();
    _ambientCtrl.stop();
    _loaderCtrl.stop();
    widget.onComplete();
  }

  @override
  void dispose() {
    _minTimer?.cancel();
    _maxWaitTimer?.cancel();
    _loaderDelayTimer?.cancel();
    _entranceCtrl.dispose();
    _ambientCtrl.dispose();
    _loaderCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final isLight = TfColors.isLight(context);
    final reduced = TfMotionConfig.isReduced(context);
    final textPrimary = isLight ? _deepNavy : TfColors.textPrimaryDark;
    final taglineColor = isLight ? _taglineSlate : TfColors.textSecondaryDark;
    final footerColor = isLight ? _footerSlate : TfColors.textTertiaryDark;

    final overlayStyle = isLight
        ? SystemUiOverlayStyle.dark.copyWith(statusBarColor: Colors.transparent)
        : SystemUiOverlayStyle.light.copyWith(statusBarColor: Colors.transparent);

    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: overlayStyle,
      child: Scaffold(
        backgroundColor: isLight ? const Color(0xFFF9FBFF) : TfColors.backgroundDark,
        body: Stack(
          fit: StackFit.expand,
          children: [
            // Atmospheric background (ice-blue gradient + glass arc + cobalt ribbon + soft alpine peaks)
            RepaintBoundary(
              child: AnimatedBuilder(
                animation: _ambientCtrl,
                builder: (_, _) {
                  final drift = reduced
                      ? 0.0
                      : Curves.easeInOut.transform(_ambientCtrl.value);
                  final scale = 1.0 + (0.022 * drift);
                  return Transform.scale(
                    scale: scale,
                    alignment: Alignment.bottomCenter,
                    child: CustomPaint(
                      painter: _SplashAtmospherePainter(
                        isLight: isLight,
                        drift: drift,
                      ),
                    ),
                  );
                },
              ),
            ),

            // Foreground responsive composition
            SafeArea(
              child: LayoutBuilder(
                builder: (context, constraints) {
                  final isCompactHeight = constraints.maxHeight < 520;
                  final logoSize = isCompactHeight
                      ? 72.0
                      : (constraints.maxWidth * 0.24).clamp(84.0, 108.0);
                  final wordmarkSize = isCompactHeight ? 30.0 : 38.0;

                  return Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 28),
                    child: Column(
                      children: [
                        // Generous intentional top air (balances peaks below)
                        const Spacer(flex: 3),

                        // Center brand focal stack
                        Semantics(
                          label: 'Tapfolio. A Tap that carries your story.',
                          header: true,
                          child: AnimatedBuilder(
                            animation: _entranceCtrl,
                            builder: (_, _) {
                              return Column(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  // Official Tapfolio logo mark
                                  Opacity(
                                    opacity: _logoOpacity.value,
                                    child: Transform.scale(
                                      scale: _logoScale.value,
                                      child: Image.asset(
                                        'assets/logo.png',
                                        width: logoSize,
                                        height: logoSize,
                                        fit: BoxFit.contain,
                                        filterQuality: FilterQuality.high,
                                        errorBuilder: (_, _, _) => Container(
                                          width: logoSize * 0.78,
                                          height: logoSize * 0.78,
                                          alignment: Alignment.center,
                                          decoration: BoxDecoration(
                                            color: TfColors.primary,
                                            borderRadius: BorderRadius.circular(20),
                                          ),
                                          child: Text(
                                            'T',
                                            style: GoogleFonts.inter(
                                              fontSize: logoSize * 0.44,
                                              fontWeight: FontWeight.w800,
                                              color: Colors.white,
                                            ),
                                          ),
                                        ),
                                      ),
                                    ),
                                  ),

                                  SizedBox(height: isCompactHeight ? 10 : 14),

                                  // Deep navy wordmark
                                  Opacity(
                                    opacity: _wordmarkOpacity.value,
                                    child: Transform.translate(
                                      offset: Offset(0, _wordmarkOffset.value),
                                      child: Text(
                                        'Tapfolio',
                                        textAlign: TextAlign.center,
                                        style: GoogleFonts.inter(
                                          fontSize: wordmarkSize,
                                          fontWeight: FontWeight.w700,
                                          letterSpacing: -1.1,
                                          height: 1.08,
                                          color: textPrimary,
                                        ),
                                      ),
                                    ),
                                  ),

                                  SizedBox(height: isCompactHeight ? 8 : 12),

                                  // Brand tagline
                                  Opacity(
                                    opacity: _taglineOpacity.value,
                                    child: Transform.translate(
                                      offset: Offset(0, _taglineOffset.value),
                                      child: Text(
                                        'A Tap that\ncarries your story.',
                                        textAlign: TextAlign.center,
                                        style: GoogleFonts.inter(
                                          fontSize: isCompactHeight ? 14 : 16,
                                          fontWeight: FontWeight.w400,
                                          letterSpacing: -0.15,
                                          height: 1.4,
                                          color: taglineColor,
                                        ),
                                      ),
                                    ),
                                  ),
                                ],
                              );
                            },
                          ),
                        ),

                        // Push footer gracefully below the atmospheric peaks
                        Spacer(flex: isCompactHeight ? 2 : 5),

                        // Bottom supporting brand line + subtle indeterminate bar
                        AnimatedBuilder(
                          animation: _entranceCtrl,
                          builder: (_, child) => Opacity(
                            opacity: _footerOpacity.value,
                            child: child,
                          ),
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              // Subtle indeterminate rail (only visible while actually initializing)
                              AnimatedOpacity(
                                opacity: _showIndeterminateBar ? 1.0 : 0.0,
                                duration: TfMotionConfig.resolve(
                                  context,
                                  TfMotionDurations.standard,
                                ),
                                curve: TfMotionCurves.enter,
                                child: SizedBox(
                                  width: (constraints.maxWidth * 0.56).clamp(140.0, 220.0),
                                  height: 4,
                                  child: ClipRRect(
                                    borderRadius: TfRadius.pillAll,
                                    child: Stack(
                                      fit: StackFit.expand,
                                      children: [
                                        ColoredBox(
                                          color: isLight
                                              ? const Color(0xFF0052FF).withValues(alpha: 0.14)
                                              : Colors.white.withValues(alpha: 0.16),
                                        ),
                                        if (reduced)
                                          FractionallySizedBox(
                                            widthFactor: 0.36,
                                            alignment: Alignment.centerLeft,
                                            child: DecoratedBox(
                                              decoration: BoxDecoration(
                                                color: TfColors.primary,
                                                borderRadius: TfRadius.pillAll,
                                              ),
                                            ),
                                          )
                                        else
                                          AnimatedBuilder(
                                            animation: _loaderCtrl,
                                            builder: (_, _) {
                                              final t = Curves.easeInOutCubic.transform(
                                                _loaderCtrl.value,
                                              );
                                              return Align(
                                                alignment: Alignment(-1.4 + (2.8 * t), 0),
                                                child: FractionallySizedBox(
                                                  widthFactor: 0.38,
                                                  child: DecoratedBox(
                                                    decoration: BoxDecoration(
                                                      color: TfColors.primary,
                                                      borderRadius: TfRadius.pillAll,
                                                    ),
                                                  ),
                                                ),
                                              );
                                            },
                                          ),
                                      ],
                                    ),
                                  ),
                                ),
                              ),

                              const SizedBox(height: 14),

                              ExcludeSemantics(
                                child: Text(
                                  'CONNECT  •  SHARE  •  GROW',
                                  textAlign: TextAlign.center,
                                  style: GoogleFonts.inter(
                                    fontSize: 11,
                                    fontWeight: FontWeight.w500,
                                    letterSpacing: 2.2,
                                    color: footerColor.withValues(alpha: 0.85),
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),

                        SizedBox(height: isCompactHeight ? 16 : 26),
                      ],
                    ),
                  );
                },
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Procedural, lightweight ice-blue atmospheric canvas inspired by the
/// Tapfolio 01/20 SplashScreen design concept:
/// 1. Clean white-to-ice-blue vertical ambient backdrop.
/// 2. Translucent frosted glass arc in the top-right corner.
/// 3. Sweeping cobalt glass ribbon across the lower third.
/// 4. Layered soft alpine peak silhouettes dissolving into cool mist.
class _SplashAtmospherePainter extends CustomPainter {
  final bool isLight;
  final double drift;

  const _SplashAtmospherePainter({
    required this.isLight,
    required this.drift,
  });

  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width;
    final h = size.height;

    // 1. Ambient white -> soft ice-blue backdrop
    final bgRect = Offset.zero & size;
    final bgPaint = Paint()
      ..shader = LinearGradient(
        begin: Alignment.topLeft,
        end: Alignment.bottomRight,
        colors: isLight
            ? const [
                Color(0xFFFFFFFF),
                Color(0xFFF6F9FF),
                Color(0xFFEAF2FF),
                Color(0xFFE1ECFF),
              ]
            : const [
                Color(0xFF0C0E12),
                Color(0xFF0E1320),
                Color(0xFF111A2E),
                Color(0xFF0F172A),
              ],
        stops: const [0.0, 0.42, 0.78, 1.0],
      ).createShader(bgRect);
    canvas.drawRect(bgRect, bgPaint);

    // Subtle soft glow behind brand center
    final haloPaint = Paint()
      ..shader = RadialGradient(
        center: const Alignment(0, -0.18),
        radius: 0.72,
        colors: isLight
            ? [
                const Color(0xFFFFFFFF).withValues(alpha: 0.85),
                const Color(0xFFDDEAFF).withValues(alpha: 0.18),
                Colors.transparent,
              ]
            : [
                const Color(0xFF0052FF).withValues(alpha: 0.12),
                Colors.transparent,
              ],
      ).createShader(bgRect);
    canvas.drawRect(bgRect, haloPaint);

    // 2. Top-right translucent glass arc sweep (very restrained)
    final arcCenter = Offset(w * 1.06, -h * 0.04 + (drift * 6));
    final arcOuterPaint = Paint()
      ..shader = RadialGradient(
        colors: isLight
            ? [
                const Color(0xFFBFD4FF).withValues(alpha: 0.28),
                const Color(0xFFE8F0FF).withValues(alpha: 0.08),
              ]
            : [
                const Color(0xFF0052FF).withValues(alpha: 0.16),
                Colors.transparent,
              ],
      ).createShader(Rect.fromCircle(center: arcCenter, radius: w * 0.62));
    canvas.drawCircle(arcCenter, w * 0.58, arcOuterPaint);

    final arcStroke = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.4
      ..color = isLight
          ? Colors.white.withValues(alpha: 0.75)
          : Colors.white.withValues(alpha: 0.10);
    canvas.drawCircle(arcCenter, w * 0.58, arcStroke);
    canvas.drawCircle(arcCenter, w * 0.44, arcStroke..strokeWidth = 0.9);

    // 3. Sweeping cobalt glass ribbon behind the peaks
    final ribbonShift = drift * 6.0;
    final ribbonBack = Path()
      ..moveTo(-w * 0.05, h * 0.79 + ribbonShift)
      ..cubicTo(
        w * 0.26,
        h * 0.74 - ribbonShift,
        w * 0.62,
        h * 0.69 + ribbonShift,
        w * 1.08,
        h * 0.52 - ribbonShift,
      )
      ..lineTo(w * 1.08, h * 0.68)
      ..cubicTo(
        w * 0.72,
        h * 0.72,
        w * 0.34,
        h * 0.80,
        -w * 0.05,
        h * 0.84,
      )
      ..close();

    canvas.drawPath(
      ribbonBack,
      Paint()
        ..shader = LinearGradient(
          begin: Alignment.bottomLeft,
          end: Alignment.topRight,
          colors: isLight
              ? [
                  const Color(0xFFBFD4FF).withValues(alpha: 0.12),
                  const Color(0xFF5A90FF).withValues(alpha: 0.30),
                  const Color(0xFF0052FF).withValues(alpha: 0.42),
                ]
              : [
                  const Color(0xFF0052FF).withValues(alpha: 0.08),
                  const Color(0xFF0052FF).withValues(alpha: 0.24),
                  const Color(0xFF3B82F6).withValues(alpha: 0.36),
                ],
        ).createShader(Rect.fromLTWH(0, h * 0.50, w, h * 0.35)),
    );

    final ribbonHighlight = Path()
      ..moveTo(-w * 0.05, h * 0.81 + ribbonShift)
      ..cubicTo(
        w * 0.30,
        h * 0.77 - ribbonShift,
        w * 0.68,
        h * 0.70 + ribbonShift,
        w * 1.08,
        h * 0.54 - ribbonShift,
      );
    canvas.drawPath(
      ribbonHighlight,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.6
        ..color = isLight
            ? Colors.white.withValues(alpha: 0.72)
            : Colors.white.withValues(alpha: 0.18),
    );

    // 4. Layered minimal alpine mountain silhouette
    // Far misty ridge
    final farRidge = Path()
      ..moveTo(0, h)
      ..lineTo(0, h * 0.84)
      ..lineTo(w * 0.18, h * 0.79)
      ..lineTo(w * 0.31, h * 0.81)
      ..lineTo(w * 0.48, h * 0.74)
      ..lineTo(w * 0.64, h * 0.77)
      ..lineTo(w * 0.82, h * 0.69)
      ..lineTo(w, h * 0.75)
      ..lineTo(w, h)
      ..close();
    canvas.drawPath(
      farRidge,
      Paint()
        ..shader = LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: isLight
              ? [
                  const Color(0xFF9FB4D6).withValues(alpha: 0.38),
                  const Color(0xFFDCE7F9).withValues(alpha: 0.20),
                ]
              : [
                  const Color(0xFF1E293B).withValues(alpha: 0.55),
                  const Color(0xFF0F172A).withValues(alpha: 0.20),
                ],
        ).createShader(Rect.fromLTWH(0, h * 0.68, w, h * 0.32)),
    );

    // Main sunlit peak (right-weighted matching concept composition)
    final mainPeak = Path()
      ..moveTo(w * 0.34, h)
      ..lineTo(w * 0.54, h * 0.80)
      ..lineTo(w * 0.63, h * 0.82)
      ..lineTo(w * 0.81, h * 0.655)
      ..lineTo(w * 0.90, h * 0.71)
      ..lineTo(w * 1.0, h * 0.685)
      ..lineTo(w, h)
      ..close();
    canvas.drawPath(
      mainPeak,
      Paint()
        ..shader = LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: isLight
              ? [
                  const Color(0xFF475C80).withValues(alpha: 0.58),
                  const Color(0xFF7D95BC).withValues(alpha: 0.35),
                  const Color(0xFFE7F0FF).withValues(alpha: 0.12),
                ]
              : [
                  const Color(0xFF334155).withValues(alpha: 0.70),
                  const Color(0xFF1E293B).withValues(alpha: 0.40),
                  const Color(0xFF0C0E12).withValues(alpha: 0.10),
                ],
          stops: const [0.0, 0.55, 1.0],
        ).createShader(Rect.fromLTWH(w * 0.34, h * 0.65, w * 0.66, h * 0.35)),
    );

    // Subtle sunlit snow facet on main peak's left slope
    final snowFacet = Path()
      ..moveTo(w * 0.81, h * 0.655)
      ..lineTo(w * 0.67, h * 0.80)
      ..lineTo(w * 0.75, h * 0.78)
      ..lineTo(w * 0.79, h * 0.73)
      ..lineTo(w * 0.81, h * 0.76)
      ..close();
    canvas.drawPath(
      snowFacet,
      Paint()
        ..color = isLight
            ? Colors.white.withValues(alpha: 0.56)
            : const Color(0xFF93C5FD).withValues(alpha: 0.16),
    );

    // Secondary crisp highlight ridge
    final secondaryPeak = Path()
      ..moveTo(w * 0.54, h * 0.80)
      ..lineTo(w * 0.46, h * 0.88)
      ..lineTo(w * 0.54, h * 0.85)
      ..close();
    canvas.drawPath(
      secondaryPeak,
      Paint()
        ..color = isLight
            ? Colors.white.withValues(alpha: 0.42)
            : const Color(0xFF93C5FD).withValues(alpha: 0.10),
    );

    // Bottom atmospheric mist dissolving peaks smoothly into the footer
    final mistRect = Rect.fromLTWH(0, h * 0.77, w, h * 0.23);
    canvas.drawRect(
      mistRect,
      Paint()
        ..shader = LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: isLight
              ? [
                  const Color(0xFFEEF4FF).withValues(alpha: 0.0),
                  const Color(0xFFEEF4FF).withValues(alpha: 0.72),
                  const Color(0xFFE7F0FF).withValues(alpha: 0.96),
                ]
              : [
                  const Color(0xFF0C0E12).withValues(alpha: 0.0),
                  const Color(0xFF0C0E12).withValues(alpha: 0.78),
                  const Color(0xFF0C0E12).withValues(alpha: 0.96),
                ],
          stops: const [0.0, 0.52, 1.0],
        ).createShader(mistRect),
    );
  }

  @override
  bool shouldRepaint(covariant _SplashAtmospherePainter oldDelegate) =>
      oldDelegate.isLight != isLight || (oldDelegate.drift - drift).abs() > 0.002;
}
