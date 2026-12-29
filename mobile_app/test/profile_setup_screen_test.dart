import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:app/models/user.dart';
import 'package:app/screens/profile_setup_screen.dart';

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  group('User.profileReady Parsing', () {
    test('parses explicit false from server and defaults legacy missing key to true', () {
      final newUser = User.fromJson({
        'id': 1,
        'name': 'New User',
        'email': 'new@tapfolio.me',
        'profileReady': false,
      });
      expect(newUser.profileReady, isFalse);

      final legacyUser = User.fromJson({
        'id': 2,
        'name': 'Existing User',
        'email': 'old@tapfolio.me',
      });
      expect(legacyUser.profileReady, isTrue);
    });
  });

  group('ProfileSetupScreen Mandatory Onboarding Tests', () {
    testWidgets('prepopulates name, persists stages 1-3 idempotently, and marks onboarding complete only at end', (tester) async {
      final savedPayloads = <Map<String, dynamic>>[];
      int cardEnsureCalls = 0;
      int completedCalls = 0;

      await tester.pumpWidget(
        MediaQuery(
          data: const MediaQueryData(disableAnimations: true),
          child: MaterialApp(
            home: ProfileSetupScreen(
              loadUserOverride: () async => User(
                id: 101,
                name: 'Mohammed Haqq',
                email: 'haqq@tapfolio.me',
                profileReady: false,
              ),
              saveOnboardingOverride: (payload) async {
                savedPayloads.add(Map<String, dynamic>.from(payload));
                return {'success': true};
              },
              ensureCardOverride: ({
                required String title,
                required String designation,
                required String bio,
                required List<String> skills,
              }) async {
                cardEnsureCalls++;
                return null;
              },
              onSetupComplete: () => completedCalls++,
            ),
          ),
        ),
      );

      await tester.pumpAndSettle();

      // Step 1: About you (name prepopulated!)
      expect(find.text('About you'), findsOneWidget);
      expect(find.text('Mohammed Haqq'), findsOneWidget);
      expect(find.text('1 of 3'), findsOneWidget);

      // Required headline validation
      await tester.ensureVisible(find.text('Continue'));
      await tester.tap(find.text('Continue'));
      await tester.pumpAndSettle();
      expect(find.text('Please enter a short headline or designation.'), findsOneWidget);
      expect(savedPayloads, isEmpty);

      // Fill headline and advance
      await tester.enterText(find.byType(TextField).at(1), 'Product Designer');
      await tester.ensureVisible(find.text('Continue'));
      await tester.tap(find.text('Continue'));
      await tester.pumpAndSettle();

      expect(savedPayloads.length, 1);
      expect(savedPayloads[0]['completeOnboarding'], isFalse);

      // Step 2: Your professional identity
      expect(find.text('Your professional identity'), findsOneWidget);
      expect(find.text('2 of 3'), findsOneWidget);
      await tester.tap(find.text('Founder'));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Continue'));
      await tester.tap(find.text('Continue'));
      await tester.pumpAndSettle();

      expect(savedPayloads.length, 2);
      expect(savedPayloads[1]['completeOnboarding'], isFalse);
      expect(savedPayloads[1]['role'], 'Founder');

      // Step 3: Your digital card
      expect(find.text('Your digital card'), findsOneWidget);
      expect(find.text('3 of 3'), findsOneWidget);
      await tester.ensureVisible(find.text('Complete setup'));
      await tester.tap(find.text('Complete setup'));
      await tester.pumpAndSettle();

      expect(cardEnsureCalls, 1);
      expect(savedPayloads.length, 3);
      expect(savedPayloads[2]['completeOnboarding'], isTrue);

      // Step 4: Completion
      expect(find.text('Your identity is ready.'), findsOneWidget);
      expect(find.text('Your Tapfolio profile has been set up successfully.'), findsOneWidget);
      expect(find.text('Go to Dashboard'), findsOneWidget);

      await tester.tap(find.text('Go to Dashboard'));
      await tester.tap(find.text('Go to Dashboard')); // idempotent
      await tester.pumpAndSettle();
      expect(completedCalls, 1);
    });

    testWidgets('network failure on Step 1 preserves entered values and shows retryable error', (tester) async {
      await tester.pumpWidget(
        MediaQuery(
          data: const MediaQueryData(disableAnimations: true),
          child: MaterialApp(
            home: ProfileSetupScreen(
              loadUserOverride: () async => User(
                id: 102,
                name: 'Alex Doe',
                email: 'alex@tapfolio.me',
                profileReady: false,
              ),
              saveOnboardingOverride: (_) async => throw Exception('offline'),
              onSetupComplete: () {},
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      await tester.enterText(find.byType(TextField).at(1), 'Engineer');
      await tester.ensureVisible(find.text('Continue'));
      await tester.tap(find.text('Continue'));
      await tester.pumpAndSettle();

      expect(find.text('About you'), findsOneWidget);
      expect(find.text('Engineer'), findsOneWidget);
      expect(find.text("Couldn't connect. Your entries are saved here—please retry."), findsOneWidget);
    });
  });
}
