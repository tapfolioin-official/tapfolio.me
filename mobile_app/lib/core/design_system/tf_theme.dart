import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import '../motion/app_motion.dart';
import 'tf_tokens.dart';

/// Centralized Material 3 ThemeData definitions for Tapfolio.
abstract final class TfTheme {
  static ThemeData light() => _build(Brightness.light);
  static ThemeData dark() => _build(Brightness.dark);

  static ThemeData _build(Brightness brightness) {
    final isLight = brightness == Brightness.light;
    final bg = isLight ? TfColors.backgroundLight : TfColors.backgroundDark;
    final surface = isLight
        ? TfColors.backgroundLight
        : TfColors.surfaceSecondaryDark;
    final surfaceSecondary = isLight
        ? TfColors.surfaceSecondaryLight
        : TfColors.surfaceSecondaryDark;
    final border = isLight ? TfColors.borderLight : TfColors.borderDark;
    final textPrimary =
        isLight ? TfColors.textPrimaryLight : TfColors.textPrimaryDark;
    final textSecondary =
        isLight ? TfColors.textSecondaryLight : TfColors.textSecondaryDark;

    final baseText = isLight
        ? ThemeData.light().textTheme
        : ThemeData.dark().textTheme;

    return ThemeData(
      useMaterial3: true,
      brightness: brightness,
      primaryColor: TfColors.primary,
      scaffoldBackgroundColor: bg,
      dividerColor: border,
      colorScheme: ColorScheme(
        brightness: brightness,
        primary: TfColors.primary,
        onPrimary: Colors.white,
        secondary: TfColors.textPrimaryLight,
        onSecondary: Colors.white,
        error: TfColors.error,
        onError: Colors.white,
        surface: surface,
        onSurface: textPrimary,
        surfaceContainerHighest: surfaceSecondary,
        outline: border,
      ),
      textTheme: GoogleFonts.interTextTheme(
        baseText.apply(
          bodyColor: textPrimary,
          displayColor: textPrimary,
        ),
      ),
      appBarTheme: AppBarTheme(
        backgroundColor: bg,
        foregroundColor: textPrimary,
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        scrolledUnderElevation: 0,
        centerTitle: false,
        titleTextStyle: TfTypography.titleMd(textPrimary),
        iconTheme: IconThemeData(color: textPrimary, size: TfIconSize.md),
      ),
      dividerTheme: DividerThemeData(
        color: border,
        thickness: 1,
        space: 1,
      ),
      cardTheme: CardThemeData(
        color: surface,
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: TfRadius.lgAll,
          side: BorderSide(color: border, width: 1),
        ),
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          backgroundColor: TfColors.primary,
          foregroundColor: Colors.white,
          elevation: 0,
          shadowColor: Colors.transparent,
          minimumSize: const Size(0, TfSize.buttonHeight),
          padding: const EdgeInsets.symmetric(horizontal: TfSpacing.lg),
          shape: RoundedRectangleBorder(borderRadius: TfRadius.mdAll),
          textStyle: GoogleFonts.inter(
            fontSize: 14,
            fontWeight: FontWeight.w600,
            letterSpacing: -0.1,
          ),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: textPrimary,
          backgroundColor: surface,
          elevation: 0,
          side: BorderSide(color: border, width: 1),
          minimumSize: const Size(0, TfSize.buttonHeight),
          padding: const EdgeInsets.symmetric(horizontal: TfSpacing.lg),
          shape: RoundedRectangleBorder(borderRadius: TfRadius.mdAll),
          textStyle: GoogleFonts.inter(
            fontSize: 14,
            fontWeight: FontWeight.w500,
            letterSpacing: -0.1,
          ),
        ),
      ),
      textButtonTheme: TextButtonThemeData(
        style: TextButton.styleFrom(
          foregroundColor: TfColors.primary,
          textStyle: GoogleFonts.inter(
            fontSize: 13.5,
            fontWeight: FontWeight.w500,
          ),
          shape: RoundedRectangleBorder(borderRadius: TfRadius.smAll),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: surfaceSecondary,
        hintStyle: TfTypography.body(textSecondary),
        labelStyle: TfTypography.label(textSecondary),
        contentPadding: const EdgeInsets.symmetric(
          horizontal: 14,
          vertical: 12,
        ),
        border: OutlineInputBorder(
          borderRadius: TfRadius.mdAll,
          borderSide: BorderSide(color: border, width: 1),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: TfRadius.mdAll,
          borderSide: BorderSide(color: border, width: 1),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: TfRadius.mdAll,
          borderSide: const BorderSide(color: TfColors.primary, width: 1.5),
        ),
        errorBorder: OutlineInputBorder(
          borderRadius: TfRadius.mdAll,
          borderSide: const BorderSide(color: TfColors.error, width: 1),
        ),
      ),
      bottomSheetTheme: BottomSheetThemeData(
        backgroundColor: surface,
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        shape: const RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(TfRadius.xl)),
        ),
      ),
      dialogTheme: DialogThemeData(
        backgroundColor: surface,
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: TfRadius.lgAll,
          side: BorderSide(color: border, width: 1),
        ),
      ),
      snackBarTheme: SnackBarThemeData(
        behavior: SnackBarBehavior.floating,
        backgroundColor: isLight ? TfColors.textPrimaryLight : TfColors.surfaceTertiaryDark,
        contentTextStyle: TfTypography.caption(Colors.white),
        shape: RoundedRectangleBorder(borderRadius: TfRadius.mdAll),
        elevation: 0,
      ),
      switchTheme: SwitchThemeData(
        thumbColor: WidgetStateProperty.all(Colors.white),
        trackColor: WidgetStateProperty.resolveWith((states) {
          if (states.contains(WidgetState.selected)) return TfColors.primary;
          return isLight ? TfColors.borderStrongLight : TfColors.borderStrongDark;
        }),
        trackOutlineColor: WidgetStateProperty.all(Colors.transparent),
      ),
      pageTransitionsTheme: const PageTransitionsTheme(
        builders: {
          TargetPlatform.android: TfPageTransitionsBuilder(),
          TargetPlatform.iOS: TfPageTransitionsBuilder(),
          TargetPlatform.macOS: TfPageTransitionsBuilder(),
          TargetPlatform.linux: TfPageTransitionsBuilder(),
          TargetPlatform.windows: TfPageTransitionsBuilder(),
        },
      ),
    );
  }
}
