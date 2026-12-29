import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:app/screens/login_screen.dart';

void main() {
  group('02 / 20 LoginScreen State Machine Tests', () {
    testWidgets('renders only supported auth controls (no fake Apple/LinkedIn)', (tester) async {
      await tester.pumpWidget(
        MaterialApp(home: LoginScreen(onLoginSuccess: () {})),
      );
      await tester.pumpAndSettle();

      expect(find.text('Welcome Back'), findsOneWidget);
      expect(find.text('Sign in to continue your journey'), findsOneWidget);
      expect(find.text('Sign In'), findsOneWidget);
      expect(find.text('Forgot Password?'), findsOneWidget);
      expect(find.text('Continue with Google'), findsOneWidget);
      expect(find.text('Your data is secure with Tapfolio'), findsOneWidget);
      expect(find.byIcon(Icons.apple), findsNothing);
    });

    testWidgets('password visibility toggle switches obscureText', (tester) async {
      await tester.pumpWidget(
        MaterialApp(home: LoginScreen(onLoginSuccess: () {})),
      );
      await tester.pumpAndSettle();

      final passwordField = () => tester.widget<TextField>(find.byType(TextField).at(1));
      expect(passwordField().obscureText, isTrue);

      await tester.tap(find.byTooltip('Show password'));
      await tester.pumpAndSettle();
      expect(passwordField().obscureText, isFalse);

      await tester.tap(find.byTooltip('Hide password'));
      await tester.pumpAndSettle();
      expect(passwordField().obscureText, isTrue);
    });

    testWidgets('submitting deduplicates rapid taps and plays success only after backend confirmation', (tester) async {
      final completer = Completer<Map<String, dynamic>>();
      int loginCalls = 0;
      bool navigated = false;

      await tester.pumpWidget(
        MaterialApp(
          home: LoginScreen(
            onLoginSuccess: () => navigated = true,
            loginOverride: (email, password) {
              loginCalls++;
              return completer.future;
            },
            postLoginOverride: () async {},
          ),
        ),
      );
      await tester.pumpAndSettle();

      await tester.enterText(find.byType(TextField).at(0), 'user@tapfolio.me');
      await tester.enterText(find.byType(TextField).at(1), 'secret123');
      await tester.pump();

      // Tap Sign In twice rapidly
      final signInFinder = find.text('Sign In');
      await tester.ensureVisible(signInFinder);
      await tester.tap(signInFinder);
      await tester.pump(const Duration(milliseconds: 40));
      await tester.tap(find.byType(CircularProgressIndicator).first, warnIfMissed: false);
      await tester.pump(const Duration(milliseconds: 40));

      expect(loginCalls, 1);
      expect(navigated, isFalse);
      expect(find.byType(CircularProgressIndicator), findsOneWidget);

      // Confirm from backend
      completer.complete({'success': true});
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 220));
      expect(find.text('Signed In'), findsOneWidget);

      await tester.pumpAndSettle();
      expect(navigated, isTrue);
    });

    testWidgets('invalid credentials shows neutral inline error, preserves inputs, clears on edit', (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          home: LoginScreen(
            onLoginSuccess: () {},
            loginOverride: (email, password) async => {
              'success': false,
              'statusCode': 401,
              'error': 'Invalid password for user@tapfolio.me',
            },
          ),
        ),
      );
      await tester.pumpAndSettle();

      await tester.enterText(find.byType(TextField).at(0), 'user@tapfolio.me');
      await tester.enterText(find.byType(TextField).at(1), 'wrongpass');
      await tester.pump();

      final signInFinder = find.text('Sign In');
      await tester.ensureVisible(signInFinder);
      await tester.tap(signInFinder);
      await tester.pumpAndSettle();

      // Neutral message — does not leak account existence or email
      expect(find.text('Incorrect email or password. Please try again.'), findsOneWidget);
      // Preserves entered values
      expect(find.text('user@tapfolio.me'), findsOneWidget);
      expect(find.text('wrongpass'), findsOneWidget);

      // Editing clears error cleanly
      await tester.enterText(find.byType(TextField).at(1), 'wrongpass2');
      await tester.pumpAndSettle();
      expect(find.text('Incorrect email or password. Please try again.'), findsNothing);
    });

    testWidgets('network error displays calm connectivity banner separately from invalid credentials', (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          home: LoginScreen(
            onLoginSuccess: () {},
            loginOverride: (email, password) async => {
              'success': false,
              'error': 'SocketException: Connection timed out',
            },
          ),
        ),
      );
      await tester.pumpAndSettle();

      await tester.enterText(find.byType(TextField).at(0), 'user@tapfolio.me');
      await tester.enterText(find.byType(TextField).at(1), 'secret123');
      await tester.pump();

      final signInFinder = find.text('Sign In');
      await tester.ensureVisible(signInFinder);
      await tester.tap(signInFinder);
      await tester.pumpAndSettle();

      expect(find.text('Connection issue. Please check your internet and try again.'), findsOneWidget);
      expect(find.byIcon(Icons.wifi_off_rounded), findsOneWidget);
      expect(find.text('Incorrect email or password. Please try again.'), findsNothing);
    });

    testWidgets('renders cleanly with reduced motion on small iPhone SE viewport', (tester) async {
      addTearDown(() => tester.view.resetPhysicalSize());
      tester.view.devicePixelRatio = 1.0;
      tester.view.physicalSize = const Size(320, 568);

      bool navigated = false;
      await tester.pumpWidget(
        MediaQuery(
          data: const MediaQueryData(disableAnimations: true),
          child: MaterialApp(
            home: LoginScreen(
              onLoginSuccess: () => navigated = true,
              loginOverride: (email, password) async => {'success': true},
              postLoginOverride: () async {},
            ),
          ),
        ),
      );
      await tester.pump();
      expect(tester.takeException(), isNull);

      await tester.enterText(find.byType(TextField).at(0), 'user@tapfolio.me');
      await tester.enterText(find.byType(TextField).at(1), 'secret123');
      await tester.ensureVisible(find.text('Sign In'));
      await tester.tap(find.text('Sign In'));
      await tester.pumpAndSettle();
      expect(navigated, isTrue);
      expect(tester.takeException(), isNull);
    });
  });
}
