import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:app/core/motion/app_motion.dart';

void main() {
  group('Tapfolio Motion System Tests', () {
    test('staggerDelay caps at maxStaggerDelay', () {
      expect(TfMotionConfig.staggerDelay(0), Duration.zero);
      expect(TfMotionConfig.staggerDelay(2), const Duration(milliseconds: 90));
      expect(TfMotionConfig.staggerDelay(20), TfMotionDurations.maxStaggerDelay);
    });

    testWidgets('TfMotionConfig respects disableAnimations MediaQuery', (tester) async {
      late Duration normalDuration;
      late Duration reducedDuration;

      await tester.pumpWidget(
        MediaQuery(
          data: const MediaQueryData(disableAnimations: false),
          child: Builder(builder: (context) {
            normalDuration = TfMotionConfig.resolve(context, TfMotionDurations.page);
            return const SizedBox.shrink();
          }),
        ),
      );

      await tester.pumpWidget(
        MediaQuery(
          data: const MediaQueryData(disableAnimations: true),
          child: Builder(builder: (context) {
            reducedDuration = TfMotionConfig.resolve(context, TfMotionDurations.page);
            return const SizedBox.shrink();
          }),
        ),
      );

      expect(normalDuration, TfMotionDurations.page);
      expect(reducedDuration, Duration.zero);
    });

    testWidgets('TfPressable enforces 48x48 min touch target and triggers onTap', (tester) async {
      bool tapped = false;
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: Center(
              child: TfPressable(
                enforceMinTouchTarget: true,
                onTap: () => tapped = true,
                child: const SizedBox(width: 20, height: 20),
              ),
            ),
          ),
        ),
      );

      final size = tester.getSize(find.byType(TfPressable));
      expect(size.width, greaterThanOrEqualTo(48));
      expect(size.height, greaterThanOrEqualTo(48));

      await tester.tap(find.byType(TfPressable));
      await tester.pumpAndSettle();
      expect(tapped, isTrue);
    });

    testWidgets('TfStaggeredReveal renders immediately under reduced motion', (tester) async {
      await tester.pumpWidget(
        const MediaQuery(
          data: MediaQueryData(disableAnimations: true),
          child: MaterialApp(
            home: Scaffold(
              body: TfStaggeredReveal(
                index: 5,
                child: Text('Instant Visible'),
              ),
            ),
          ),
        ),
      );

      expect(find.text('Instant Visible'), findsOneWidget);
      expect(find.byType(AnimatedOpacity), findsNothing);
    });

    testWidgets('TfSuccessCheck, TfNfcRipple, TfSkeletonBox, and TfAnimatedNumber dispose cleanly', (tester) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: Scaffold(
            body: Column(
              children: [
                TfSuccessCheck(triggerHaptic: false),
                TfNfcRipple(child: Icon(Icons.nfc)),
                TfSkeletonBox(width: 100, height: 14),
                TfAnimatedNumber(value: 42, style: TextStyle(fontSize: 16)),
              ],
            ),
          ),
        ),
      );

      await tester.pump(const Duration(milliseconds: 500));
      expect(find.text('42'), findsOneWidget);
      expect(find.byIcon(Icons.nfc), findsOneWidget);

      // Unmount cleanly (verifies no active ticker assertions)
      await tester.pumpWidget(const SizedBox.shrink());
      expect(tester.takeException(), isNull);
    });
  });
}
