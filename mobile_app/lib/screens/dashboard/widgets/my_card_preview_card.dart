import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:font_awesome_flutter/font_awesome_flutter.dart';
import '../../../core/design_system/design_system.dart';
import '../../../core/motion/app_motion.dart';
import '../../../models/profile.dart';
import '../../../models/card_item.dart';
import '../../../models/social_link.dart';

/// Interactive, Apple-Wallet / Revolut-style metallic NFC identity card.
///
/// Supports subtle 3D tilt with moving specular sheen on drag, spring reset,
/// gentle NFC wave pulse, and a clean management surface underneath.
class MyCardPreviewCard extends StatefulWidget {
  final Profile profile;
  final CardItem? card;
  final bool isLeadCaptureEnabled;
  final ValueChanged<bool> onToggleLeadCapture;
  final VoidCallback onPreviewTap;
  final VoidCallback onOptionsTap;
  final VoidCallback onAddSocialTap;

  const MyCardPreviewCard({
    super.key,
    required this.profile,
    this.card,
    required this.isLeadCaptureEnabled,
    required this.onToggleLeadCapture,
    required this.onPreviewTap,
    required this.onOptionsTap,
    required this.onAddSocialTap,
  });

  @override
  State<MyCardPreviewCard> createState() => _MyCardPreviewCardState();
}

class _MyCardPreviewCardState extends State<MyCardPreviewCard>
    with TickerProviderStateMixin {
  late bool _leadCapture;
  late final AnimationController _tiltResetCtrl;
  late final AnimationController _nfcPulseCtrl;

  double _tiltX = 0; // -1 .. 1
  double _tiltY = 0; // -1 .. 1
  double _startTiltX = 0;
  double _startTiltY = 0;
  bool _pressed = false;

  @override
  void initState() {
    super.initState();
    _leadCapture = widget.card?.collectLeads ?? widget.isLeadCaptureEnabled;

    _tiltResetCtrl = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 420),
    )..addListener(() {
        final t = Curves.easeOutBack.transform(_tiltResetCtrl.value).clamp(0.0, 1.15);
        setState(() {
          _tiltX = _startTiltX * (1 - t);
          _tiltY = _startTiltY * (1 - t);
        });
      });

    _nfcPulseCtrl = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 2200),
    );
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (TfMotionConfig.isReduced(context)) {
      _nfcPulseCtrl.stop();
    } else if (!_nfcPulseCtrl.isAnimating) {
      _nfcPulseCtrl.repeat();
    }
  }

  @override
  void didUpdateWidget(covariant MyCardPreviewCard oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.card?.collectLeads != widget.card?.collectLeads) {
      _leadCapture = widget.card?.collectLeads ?? widget.isLeadCaptureEnabled;
    } else if (oldWidget.isLeadCaptureEnabled != widget.isLeadCaptureEnabled) {
      _leadCapture = widget.isLeadCaptureEnabled;
    }
  }

  @override
  void dispose() {
    _tiltResetCtrl.dispose();
    _nfcPulseCtrl.dispose();
    super.dispose();
  }

  void _onPanUpdate(DragUpdateDetails d, Size size) {
    _tiltResetCtrl.stop();
    setState(() {
      _tiltX = (_tiltX + d.delta.dx / (size.width * 0.45)).clamp(-1.0, 1.0);
      _tiltY = (_tiltY + d.delta.dy / (size.height * 0.45)).clamp(-1.0, 1.0);
    });
  }

  void _onPanEnd([DragEndDetails? _]) {
    _startTiltX = _tiltX;
    _startTiltY = _tiltY;
    _tiltResetCtrl.forward(from: 0);
  }

  @override
  Widget build(BuildContext context) {
    final p = widget.profile;
    final card = widget.card;
    final isLight = TfColors.isLight(context);
    final reducedMotion = MediaQuery.maybeDisableAnimationsOf(context) ?? false;

    final displayName = p.name.isNotEmpty
        ? p.name
        : ((card != null && card.name.isNotEmpty && card.name.toLowerCase() != 'my card')
            ? card.name
            : 'Tapfolio User');
    final cardTitle = (card?.title.isNotEmpty == true) ? card!.title : 'Personal Card';
    final role = (card?.designation.isNotEmpty == true)
        ? card!.designation
        : p.tagline;

    Color accentColor = TfColors.primary;
    if (card != null && card.themeColor.isNotEmpty) {
      try {
        accentColor = Color(int.parse(card.themeColor));
      } catch (_) {}
    }

    final displayTags = (card != null && card.skills.isNotEmpty)
        ? card.skills
        : p.tags.map((t) => t.text).where((t) => t.isNotEmpty).toList();

    final rotateY = reducedMotion ? 0.0 : _tiltX * 0.14;
    final rotateX = reducedMotion ? 0.0 : -_tiltY * 0.12;

    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: TfSpacing.lg, vertical: TfSpacing.xs),
      child: Column(
        children: [
          // ── Centerpiece 3D Interactive Metallic Identity Card ─────────────
          LayoutBuilder(
            builder: (context, constraints) {
              final width = constraints.maxWidth;
              final height = width / 1.64;
              return GestureDetector(
                onTapDown: (_) => setState(() => _pressed = true),
                onTapCancel: () => setState(() => _pressed = false),
                onTapUp: (_) {
                  setState(() => _pressed = false);
                  HapticFeedback.lightImpact();
                  widget.onPreviewTap();
                },
                onPanUpdate: (d) => _onPanUpdate(d, Size(width, height)),
                onPanEnd: _onPanEnd,
                child: AnimatedScale(
                  scale: (!reducedMotion && _pressed)
                      ? TfMotionMetrics.pressScaleCard
                      : 1.0,
                  duration: TfMotionConfig.resolve(context, TfMotionDurations.instant),
                  curve: TfMotionCurves.enter,
                  child: Transform(
                    alignment: Alignment.center,
                    transform: Matrix4.identity()
                      ..setEntry(3, 2, 0.0012)
                      ..rotateX(rotateX)
                      ..rotateY(rotateY),
                    child: Container(
                      width: width,
                      height: height,
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(20),
                        gradient: LinearGradient(
                          begin: Alignment.topLeft,
                          end: Alignment.bottomRight,
                          colors: [
                            Color.lerp(const Color(0xFF003ED1), accentColor, 0.45)!,
                            accentColor,
                            Color.lerp(accentColor, const Color(0xFF1D78FF), 0.55)!,
                          ],
                        ),
                        boxShadow: [
                          BoxShadow(
                            color: accentColor.withValues(alpha: isLight ? 0.28 : 0.36),
                            blurRadius: 24,
                            spreadRadius: -4,
                            offset: const Offset(0, 12),
                          ),
                          BoxShadow(
                            color: Colors.black.withValues(alpha: isLight ? 0.12 : 0.35),
                            blurRadius: 12,
                            offset: const Offset(0, 4),
                          ),
                        ],
                        border: Border.all(
                          color: Colors.white.withValues(alpha: 0.14),
                          width: 1,
                        ),
                      ),
                      child: ClipRRect(
                        borderRadius: BorderRadius.circular(20),
                        child: Stack(
                          children: [
                            // Subtle architectural diagonal light sheen driven by tilt
                            Positioned.fill(
                              child: IgnorePointer(
                                child: DecoratedBox(
                                  decoration: BoxDecoration(
                                    gradient: RadialGradient(
                                      center: Alignment(0.55 - _tiltX * 0.6, -0.55 - _tiltY * 0.6),
                                      radius: 1.05,
                                      colors: [
                                        Colors.white.withValues(alpha: 0.20),
                                        accentColor.withValues(alpha: 0.10),
                                        Colors.transparent,
                                      ],
                                    ),
                                  ),
                                ),
                              ),
                            ),

                            // Subtle curved geometric arc (refined hardware motif)
                            Positioned(
                              right: -55,
                              bottom: -75,
                              child: Container(
                                width: 210,
                                height: 210,
                                decoration: BoxDecoration(
                                  shape: BoxShape.circle,
                                  border: Border.all(
                                    color: Colors.white.withValues(alpha: 0.08),
                                    width: 1.5,
                                  ),
                                ),
                              ),
                            ),
                            Positioned(
                              right: -25,
                              bottom: -45,
                              child: Container(
                                width: 150,
                                height: 150,
                                decoration: BoxDecoration(
                                  shape: BoxShape.circle,
                                  border: Border.all(
                                    color: Colors.white.withValues(alpha: 0.06),
                                    width: 1.2,
                                  ),
                                ),
                              ),
                            ),

                            // Bottom satin accent bar
                            Positioned(
                              left: 0,
                              right: 0,
                              bottom: 0,
                              child: Container(
                                height: 3,
                                decoration: BoxDecoration(
                                  gradient: LinearGradient(
                                    colors: [
                                      accentColor.withValues(alpha: 0.35),
                                      Colors.white.withValues(alpha: 0.65),
                                      accentColor,
                                    ],
                                  ),
                                ),
                              ),
                            ),

                            // Card content
                            Padding(
                              padding: const EdgeInsets.all(20),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                children: [
                                  // Header: brand + animated NFC icon
                                  Row(
                                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                    children: [
                                      Row(
                                        mainAxisSize: MainAxisSize.min,
                                        children: [
                                          Container(
                                            width: 24,
                                            height: 24,
                                            alignment: Alignment.center,
                                            decoration: BoxDecoration(
                                              color: Colors.white,
                                              borderRadius: BorderRadius.circular(6),
                                            ),
                                            child: Text(
                                              'T',
                                              style: TfTypography.captionMedium(accentColor).copyWith(
                                                fontWeight: FontWeight.w800,
                                                fontSize: 13,
                                              ),
                                            ),
                                          ),
                                          const SizedBox(width: 9),
                                          Text(
                                            'TAPFOLIO',
                                            style: TfTypography.micro(Colors.white).copyWith(
                                              letterSpacing: 2.0,
                                              fontWeight: FontWeight.w700,
                                              fontSize: 11.5,
                                            ),
                                          ),
                                        ],
                                      ),
                                      AnimatedBuilder(
                                        animation: _nfcPulseCtrl,
                                        builder: (_, _) {
                                          final wave = reducedMotion
                                              ? 0.85
                                              : 0.65 + 0.35 * math.sin(_nfcPulseCtrl.value * 2 * math.pi);
                                          return Stack(
                                            alignment: Alignment.center,
                                            children: [
                                              if (!reducedMotion)
                                                Container(
                                                  width: 26 + (_nfcPulseCtrl.value * 14),
                                                  height: 26 + (_nfcPulseCtrl.value * 14),
                                                  decoration: BoxDecoration(
                                                    shape: BoxShape.circle,
                                                    border: Border.all(
                                                      color: Colors.white.withValues(
                                                        alpha: (1 - _nfcPulseCtrl.value) * 0.25,
                                                      ),
                                                      width: 1,
                                                    ),
                                                  ),
                                                ),
                                              Icon(
                                                Icons.contactless_rounded,
                                                color: Colors.white.withValues(alpha: wave),
                                                size: 22,
                                              ),
                                            ],
                                          );
                                        },
                                      ),
                                    ],
                                  ),

                                  // Footer: owner name, role & NFC status pill
                                  Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      Text(
                                        displayName,
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: TfTypography.titleLg(Colors.white).copyWith(
                                          fontSize: 21,
                                          fontWeight: FontWeight.w700,
                                          letterSpacing: -0.4,
                                        ),
                                      ),
                                      if (role.isNotEmpty) ...[
                                        const SizedBox(height: 3),
                                        Text(
                                          role,
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: TfTypography.caption(
                                            Colors.white.withValues(alpha: 0.78),
                                          ),
                                        ),
                                      ],
                                      const SizedBox(height: 14),
                                      Row(
                                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                        children: [
                                          Text(
                                            cardTitle,
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                            style: TfTypography.micro(
                                              Colors.white.withValues(alpha: 0.62),
                                            ),
                                          ),
                                          Container(
                                            padding: const EdgeInsets.symmetric(
                                              horizontal: 8,
                                              vertical: 3,
                                            ),
                                            decoration: BoxDecoration(
                                              color: Colors.white.withValues(alpha: 0.14),
                                              borderRadius: TfRadius.pillAll,
                                              border: Border.all(
                                                color: Colors.white.withValues(alpha: 0.18),
                                                width: 0.8,
                                              ),
                                            ),
                                            child: Text(
                                              'NFC Ready',
                                              style: TfTypography.micro(Colors.white).copyWith(
                                                fontSize: 10,
                                                fontWeight: FontWeight.w600,
                                              ),
                                            ),
                                          ),
                                        ],
                                      ),
                                    ],
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              );
            },
          ),

          const SizedBox(height: 12),

          // ── Elevated White Card Management Surface ────────────────────────
          Container(
            padding: const EdgeInsets.fromLTRB(14, 12, 10, 12),
            decoration: BoxDecoration(
              color: TfColors.background(context),
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: TfColors.border(context), width: 1),
              boxShadow: [
                BoxShadow(
                  color: Colors.black.withValues(alpha: isLight ? 0.035 : 0.25),
                  blurRadius: 14,
                  offset: const Offset(0, 4),
                ),
              ],
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    const TfStatusBadge(label: 'Active', tone: TfStatusTone.success),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        cardTitle,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TfTypography.captionMedium(TfColors.textSecondary(context)),
                      ),
                    ),
                    Semantics(
                      label: 'Card options',
                      button: true,
                      child: InkWell(
                        onTap: () {
                          HapticFeedback.lightImpact();
                          widget.onOptionsTap();
                        },
                        borderRadius: TfRadius.smAll,
                        child: Padding(
                          padding: const EdgeInsets.all(6),
                          child: Icon(
                            Icons.more_horiz_rounded,
                            size: TfIconSize.md,
                            color: TfColors.textSecondary(context),
                          ),
                        ),
                      ),
                    ),
                  ],
                ),

                if (displayTags.isNotEmpty) ...[
                  const SizedBox(height: 10),
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: [
                      for (final tag in displayTags.take(3))
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
                          decoration: BoxDecoration(
                            color: TfColors.surfaceSecondary(context),
                            borderRadius: BorderRadius.circular(7),
                          ),
                          child: Text(
                            tag,
                            style: TfTypography.micro(TfColors.textSecondary(context)).copyWith(
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ),
                      if (displayTags.length > 3)
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
                          decoration: BoxDecoration(
                            color: TfColors.primarySubtle(context),
                            borderRadius: BorderRadius.circular(7),
                          ),
                          child: Text(
                            '+${displayTags.length - 3}',
                            style: TfTypography.micro(TfColors.primary).copyWith(
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ),
                    ],
                  ),
                ],

                const SizedBox(height: 12),
                Divider(height: 1, color: TfColors.border(context)),
                const SizedBox(height: 10),

                Row(
                  children: [
                    Expanded(
                      child: Row(
                        children: [
                          for (final social in p.socials.take(4))
                            Padding(
                              padding: const EdgeInsets.only(right: 7),
                              child: _SocialMiniIcon(social: social),
                            ),
                          InkWell(
                            onTap: () {
                              HapticFeedback.lightImpact();
                              widget.onAddSocialTap();
                            },
                            borderRadius: TfRadius.smAll,
                            child: Container(
                              width: 30,
                              height: 30,
                              decoration: BoxDecoration(
                                color: TfColors.primarySubtle(context),
                                borderRadius: BorderRadius.circular(8),
                              ),
                              alignment: Alignment.center,
                              child: const Icon(
                                Icons.add_rounded,
                                size: 16,
                                color: TfColors.primary,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                    Text(
                      'Collect leads',
                      style: TfTypography.captionMedium(TfColors.textSecondary(context)),
                    ),
                    const SizedBox(width: 4),
                    SizedBox(
                      height: 28,
                      child: Transform.scale(
                        scale: 0.78,
                        child: Switch.adaptive(
                          value: _leadCapture,
                          activeTrackColor: TfColors.primary,
                          onChanged: (val) {
                            HapticFeedback.selectionClick();
                            setState(() => _leadCapture = val);
                            widget.onToggleLeadCapture(val);
                          },
                        ),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _SocialMiniIcon extends StatelessWidget {
  final SocialLink social;

  const _SocialMiniIcon({required this.social});

  @override
  Widget build(BuildContext context) {
    final platform = social.platform.toLowerCase();
    final isLight = TfColors.isLight(context);
    Widget icon;
    if (platform.contains('instagram')) {
      icon = const FaIcon(FontAwesomeIcons.instagram, size: 13, color: Color(0xFFE1306C));
    } else if (platform.contains('linkedin')) {
      icon = const FaIcon(FontAwesomeIcons.linkedinIn, size: 13, color: Color(0xFF0A66C2));
    } else if (platform.contains('twitter') || platform.contains('x')) {
      icon = FaIcon(FontAwesomeIcons.xTwitter, size: 12, color: TfColors.textPrimary(context));
    } else if (platform.contains('whatsapp')) {
      icon = const FaIcon(FontAwesomeIcons.whatsapp, size: 13, color: Color(0xFF16A34A));
    } else if (platform.contains('github')) {
      icon = FaIcon(FontAwesomeIcons.github, size: 13, color: isLight ? const Color(0xFF101318) : Colors.white);
    } else {
      icon = const Icon(Icons.link_rounded, size: 14, color: TfColors.primary);
    }

    return Container(
      width: 30,
      height: 30,
      decoration: BoxDecoration(
        color: TfColors.surfaceSecondary(context),
        borderRadius: BorderRadius.circular(8),
      ),
      alignment: Alignment.center,
      child: icon,
    );
  }
}
