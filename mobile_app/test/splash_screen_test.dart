import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:app/screens/splash_screen.dart';

void main() {
  group('01 / 20 SplashScreen Widget Tests', () {
    testWidgets('renders official brand wordmark, tagline, and footer', (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          home: SplashScreen(onComplete: () {}),
        ),
      );

      expect(find.text('Tapfolio'), findsOneWidget);
      expect(find.text('A Tap that\ncarries your story.'), findsOneWidget);
      expect(find.text('CONNECT  •  SHARE  •  GROW'), findsOneWidget);

      await tester.pumpWidget(const SizedBox.shrink());
      expect(tester.takeException(), isNull);
    });

    testWidgets('completes immediately without waiting under reduced motion', (tester) async {
      bool completed = false;
      await tester.pumpWidget(
        MediaQuery(
          data: const MediaQueryData(disableAnimations: true),
          child: MaterialApp(
            home: SplashScreen(
              onComplete: () => completed = true,
            ),
          ),
        ),
      );

      await tester.pump();
      expect(completed, isTrue);

      await tester.pumpWidget(const SizedBox.shrink());
      expect(tester.takeException(), isNull);
    });

    testWidgets('waits while isInitializing is true and completes once false', (tester) async {
      bool completed = false;
      await tester.pumpWidget(
        MediaQuery(
          data: const MediaQueryData(disableAnimations: true),
          child: MaterialApp(
            home: SplashScreen(
              isInitializing: true,
              onComplete: () => completed = true,
            ),
          ),
        ),
      );

      await tester.pump();
      expect(completed, isFalse);

      await tester.pumpWidget(
        MediaQuery(
          data: const MediaQueryData(disableAnimations: true),
          child: MaterialApp(
            home: SplashScreen(
              isInitializing: false,
              onComplete: () => completed = true,
            ),
          ),
        ),
      );

      await tester.pump();
      expect(completed, isTrue);
    });

    testWidgets('renders without overflow on small phone and landscape viewports', (tester) async {
      addTearDown(() => tester.view.resetPhysicalSize());
      tester.view.devicePixelRatio = 1.0;

      // Small iPhone SE viewport
      tester.view.physicalSize = const Size(320, 568);
      await tester.pumpWidget(
        MaterialApp(home: SplashScreen(onComplete: () {})),
      );
      await tester.pump(const Duration(milliseconds: 700));
      expect(tester.takeException(), isNull);

      // Landscape phone viewport
      tester.view.physicalSize = const Size(844, 390);
      await tester.pumpWidget(
        MaterialApp(home: SplashScreen(onComplete: () {})),
      );
      await tester.pump(const Duration(milliseconds: 100));
      expect(tester.takeException(), isNull);

      await tester.pumpWidget(const SizedBox.shrink());
    });

    testWidgets('force-completes at safety ceiling even if isInitializing never clears', (tester) async {
      bool completed = false;
      await tester.pumpWidget(
        MaterialApp(
          home: SplashScreen(
            isInitializing: true,
            onComplete: () => completed = true,
          ),
        ),
      );

      await tester.pump(const Duration(milliseconds: 750));
      expect(completed, isFalse);

      await tester.pump(const Duration(milliseconds: 950));
      expect(completed, isTrue);

      await tester.pumpWidget(const SizedBox.shrink());
      expect(tester.takeException(), isNull);
    });
  });
}
