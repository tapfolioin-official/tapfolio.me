import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:app/features/auth/register/registration_controller.dart';
import 'package:app/features/auth/register/registration_models.dart';
import 'package:app/features/auth/register/registration_repository.dart';
import 'package:app/features/auth/register/registration_validators.dart';
import 'package:app/screens/register_screen.dart';

class _FakeRegistrationRepository implements RegistrationRepository {
  int sendOtpCalls = 0;
  int verifyOtpCalls = 0;
  int resendOtpCalls = 0;
  int registerCalls = 0;
  int initProfileCalls = 0;

  Future<RegistrationResponse> Function(String email)? onSendOtp;
  Future<RegistrationResponse> Function(String email)? onResendOtp;
  Future<RegistrationResponse> Function(String email, String otp)? onVerifyOtp;
  Future<RegistrationResponse> Function(RegistrationRequest req)? onRegister;

  @override
  Future<RegistrationResponse> sendOtp(String email) {
    sendOtpCalls++;
    return onSendOtp?.call(email) ??
        Future.value(const RegistrationResponse(success: true, statusCode: 200));
  }

  @override
  Future<RegistrationResponse> resendOtp(String email) {
    resendOtpCalls++;
    return onResendOtp?.call(email) ??
        Future.value(const RegistrationResponse(success: true, statusCode: 200));
  }

  @override
  Future<RegistrationResponse> verifyOtp(String email, String otp) {
    verifyOtpCalls++;
    return onVerifyOtp?.call(email, otp) ??
        Future.value(const RegistrationResponse(success: true, statusCode: 200));
  }

  @override
  Future<RegistrationResponse> register(RegistrationRequest request) {
    registerCalls++;
    return onRegister?.call(request) ??
        Future.value(const RegistrationResponse(
          success: true,
          statusCode: 201,
          hasSession: true,
          username: 'newuser',
        ));
  }

  @override
  Future<void> initializeProfileAfterSignup() async {
    initProfileCalls++;
  }
}

void main() {
  group('RegistrationValidators Tests', () {
    test('rejects empty and whitespace-only names; accepts international Unicode names', () {
      expect(RegistrationValidators.validateName(''), isNotNull);
      expect(RegistrationValidators.validateName('   '), isNotNull);
      expect(RegistrationValidators.validateName('A'), isNotNull);
      expect(RegistrationValidators.validateName('José María'), isNull);
      expect(RegistrationValidators.validateName('محمد نبراز'), isNull);
      expect(RegistrationValidators.validateName('田中太郎'), isNull);
    });

    test('validates email format cleanly', () {
      expect(RegistrationValidators.validateEmail(''), isNotNull);
      expect(RegistrationValidators.validateEmail('not-an-email'), isNotNull);
      expect(RegistrationValidators.validateEmail('user@tapfolio.me'), isNull);
      expect(RegistrationValidators.validateEmail('  User+Tag@Example.co.uk  '), isNull);
    });

    test('validates password policy without trimming and checks exact confirm match', () {
      expect(RegistrationValidators.validatePassword(''), isNotNull);
      expect(RegistrationValidators.validatePassword('12345'), isNotNull);
      expect(RegistrationValidators.validatePassword('123456'), isNull);
      // Spaces are preserved and counted, never silently trimmed
      expect(RegistrationValidators.validatePassword('      '), isNull);
      expect(RegistrationValidators.validateConfirmPassword('secret1', 'secret2'), isNotNull);
      expect(RegistrationValidators.validateConfirmPassword('secret1', 'secret1'), isNull);
    });

    test('validates 6-digit OTP code', () {
      expect(RegistrationValidators.validateOtp(''), isNotNull);
      expect(RegistrationValidators.validateOtp('12345'), isNotNull);
      expect(RegistrationValidators.validateOtp('123456'), isNull);
    });
  });

  group('RegistrationController Tests', () {
    test('invalid form never calls repository', () async {
      final repo = _FakeRegistrationRepository();
      final ctrl = RegistrationController(repository: repo);

      await ctrl.submitAccountDetails(
        name: ' ',
        email: 'bad',
        password: '123',
        confirmPassword: '456',
      );

      expect(repo.sendOtpCalls, 0);
      expect(ctrl.state, isA<RegistrationInvalidForm>());
      final invalid = ctrl.state as RegistrationInvalidForm;
      expect(invalid.firstInvalidField, 'name');
      ctrl.dispose();
    });

    test('deduplicates rapid sendOtp submissions and completes verify -> register (201)', () async {
      final repo = _FakeRegistrationRepository();
      final sendCompleter = Completer<RegistrationResponse>();
      repo.onSendOtp = (_) => sendCompleter.future;

      final ctrl = RegistrationController(repository: repo);

      final f1 = ctrl.submitAccountDetails(
        name: 'Mohammed',
        email: 'mohammed@tapfolio.me',
        password: 'secretPassword1',
        confirmPassword: 'secretPassword1',
      );
      final f2 = ctrl.submitAccountDetails(
        name: 'Mohammed',
        email: 'mohammed@tapfolio.me',
        password: 'secretPassword1',
        confirmPassword: 'secretPassword1',
      );

      expect(repo.sendOtpCalls, 1);
      expect(ctrl.state, isA<RegistrationSubmitting>());

      sendCompleter.complete(const RegistrationResponse(success: true, statusCode: 200));
      await Future.wait([f1, f2]);

      expect(ctrl.state, isA<RegistrationVerificationRequired>());

      await ctrl.verifyAndRegister('123456');
      expect(repo.verifyOtpCalls, 1);
      expect(repo.registerCalls, 1);
      expect(repo.initProfileCalls, 1);
      expect(ctrl.state, isA<RegistrationSuccess>());
      expect((ctrl.state as RegistrationSuccess).hasSession, isTrue);
      ctrl.dispose();
    });

    test('maps duplicate email neutrally and handles no-session 201 cleanly', () async {
      final repo = _FakeRegistrationRepository()
        ..onSendOtp = (_) async => const RegistrationResponse(
              success: false,
              statusCode: 400,
              rawError: 'A user with this email address already exists.',
            );
      final ctrl = RegistrationController(repository: repo);

      await ctrl.submitAccountDetails(
        name: 'Jane Doe',
        email: 'jane@tapfolio.me',
        password: 'secretPassword1',
        confirmPassword: 'secretPassword1',
      );

      expect(ctrl.state, isA<RegistrationFailure>());
      final failure = ctrl.state as RegistrationFailure;
      expect(failure.type, RegistrationFailureType.emailAlreadyRegistered);
      expect(failure.message, 'This email may already be registered. Try signing in instead.');
      ctrl.dispose();

      // Now verify no-session register response
      final repo2 = _FakeRegistrationRepository()
        ..onRegister = (_) async => const RegistrationResponse(
              success: true,
              statusCode: 201,
              hasSession: false,
            );
      final ctrl2 = RegistrationController(repository: repo2);
      await ctrl2.submitAccountDetails(
        name: 'Jane Doe',
        email: 'jane2@tapfolio.me',
        password: 'secretPassword1',
        confirmPassword: 'secretPassword1',
      );
      await ctrl2.verifyAndRegister('654321');
      expect(ctrl2.state, isA<RegistrationSuccess>());
      expect((ctrl2.state as RegistrationSuccess).hasSession, isFalse);
      expect(repo2.initProfileCalls, 0);
      ctrl2.dispose();
    });

    test('network error and server 500 map safely; disposed controller ignores late response', () async {
      final repo = _FakeRegistrationRepository()
        ..onSendOtp = (_) async => throw Exception('SocketException: Network unreachable');
      final ctrl = RegistrationController(repository: repo);

      await ctrl.submitAccountDetails(
        name: 'Test User',
        email: 't@tapfolio.me',
        password: 'secretPassword1',
        confirmPassword: 'secretPassword1',
      );
      expect(ctrl.state, isA<RegistrationFailure>());
      expect((ctrl.state as RegistrationFailure).message,
          "Couldn't connect. Check your internet and try again.");
      ctrl.dispose();

      // Disposed controller guard test
      final repoLate = _FakeRegistrationRepository();
      final completer = Completer<RegistrationResponse>();
      repoLate.onSendOtp = (_) => completer.future;
      final ctrlLate = RegistrationController(repository: repoLate);
      final pending = ctrlLate.submitAccountDetails(
        name: 'Late User',
        email: 'late@tapfolio.me',
        password: 'secretPassword1',
        confirmPassword: 'secretPassword1',
      );
      ctrlLate.dispose();
      completer.complete(const RegistrationResponse(success: true, statusCode: 200));
      await pending;
    });
  });

  group('03 / 20 RegisterScreen Widget Tests', () {
    testWidgets('renders all 4 fields, visibility toggles, and clears inline errors on fix', (tester) async {
      final repo = _FakeRegistrationRepository();
      await tester.pumpWidget(
        MaterialApp(
          home: RegisterScreen(
            onLoginSuccess: () {},
            repositoryOverride: repo,
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Create your account'), findsOneWidget);
      expect(find.text('Full Name'), findsOneWidget);
      expect(find.text('Email Address'), findsOneWidget);
      expect(find.text('Password'), findsOneWidget);
      expect(find.text('Confirm Password'), findsOneWidget);

      // Toggle both password fields
      final pwField = () => tester.widget<TextField>(find.byType(TextField).at(2));
      final confirmField = () => tester.widget<TextField>(find.byType(TextField).at(3));
      expect(pwField().obscureText, isTrue);
      expect(confirmField().obscureText, isTrue);

      await tester.tap(find.byTooltip('Show password'));
      await tester.tap(find.byTooltip('Show confirm password'));
      await tester.pumpAndSettle();
      expect(pwField().obscureText, isFalse);
      expect(confirmField().obscureText, isFalse);

      // Invalid submit shows errors & does not call API
      await tester.ensureVisible(find.text('Create account'));
      await tester.tap(find.text('Create account'));
      await tester.pumpAndSettle();
      expect(find.text('Please enter your full name.'), findsOneWidget);
      expect(repo.sendOtpCalls, 0);

      // Fixing name clears its error automatically
      await tester.enterText(find.byType(TextField).at(0), 'José María');
      await tester.pumpAndSettle();
      expect(find.text('Please enter your full name.'), findsNothing);
    });

    testWidgets('completes Stage 1 -> EmailVerificationScreen -> success under reduced motion on 320x568', (tester) async {
      addTearDown(() => tester.view.resetPhysicalSize());
      tester.view.devicePixelRatio = 1.0;
      tester.view.physicalSize = const Size(320, 568);

      final repo = _FakeRegistrationRepository();
      bool loggedIn = false;

      await tester.pumpWidget(
        MediaQuery(
          data: const MediaQueryData(disableAnimations: true),
          child: MaterialApp(
            home: RegisterScreen(
              onLoginSuccess: () => loggedIn = true,
              repositoryOverride: repo,
            ),
          ),
        ),
      );
      await tester.pump();
      expect(tester.takeException(), isNull);

      await tester.enterText(find.byType(TextField).at(0), 'Mohammed Haqq');
      await tester.enterText(find.byType(TextField).at(1), 'haqq@tapfolio.me');
      await tester.enterText(find.byType(TextField).at(2), 'StrongPass1!');
      await tester.enterText(find.byType(TextField).at(3), 'StrongPass1!');
      await tester.ensureVisible(find.text('Create account'));
      await tester.tap(find.text('Create account'));
      await tester.pumpAndSettle();

      // Verifies navigation to dedicated EmailVerificationScreen with masked email
      expect(find.text('Check your email'), findsOneWidget);
      expect(find.text('ha***@tapfolio.me'), findsOneWidget);
      expect(find.textContaining('Resend code in'), findsOneWidget);
      expect(tester.takeException(), isNull);

      await tester.enterText(find.byType(TextField).first, '123456');
      await tester.ensureVisible(find.text('Verify email'));
      await tester.tap(find.text('Verify email'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 50));

      // Verify success screen is perfectly horizontally centered + has explicit CTA
      expect(find.text('Email verified'), findsOneWidget);
      expect(find.text('Your Tapfolio account is ready.'), findsOneWidget);
      expect(find.text('Go to dashboard'), findsOneWidget);

      final screenCenterX = tester.view.physicalSize.width / 2;
      final headingCenterX = tester.getCenter(find.text('Email verified')).dx;
      final subtitleCenterX = tester.getCenter(find.text('Your Tapfolio account is ready.')).dx;
      final buttonCenterX = tester.getCenter(find.text('Go to dashboard')).dx;
      expect((headingCenterX - screenCenterX).abs(), lessThanOrEqualTo(2.0));
      expect((subtitleCenterX - screenCenterX).abs(), lessThanOrEqualTo(2.0));
      expect((buttonCenterX - screenCenterX).abs(), lessThanOrEqualTo(2.0));

      // Tapping Go to dashboard immediately navigates cleanly and prevents auto-timer race
      await tester.tap(find.text('Go to dashboard'));
      await tester.pumpAndSettle();

      expect(loggedIn, isTrue);
      expect(tester.takeException(), isNull);
    });

    testWidgets('EmailVerificationScreen unwinds pushed stack back to root dashboard (never stuck)', (tester) async {
      final repo = _FakeRegistrationRepository();
      bool loggedIn = false;
      int loginCalls = 0;

      await tester.pumpWidget(
        MaterialApp(
          home: Builder(
            builder: (rootCtx) => StatefulBuilder(
              builder: (_, setRootState) {
                if (loggedIn) {
                  return const Scaffold(body: Center(child: Text('HOME_DASHBOARD')));
                }
                return Scaffold(
                  body: Center(
                    child: ElevatedButton(
                      onPressed: () {
                        Navigator.of(rootCtx).push(
                          MaterialPageRoute(
                            builder: (_) => RegisterScreen(
                              repositoryOverride: repo,
                              onLoginSuccess: () {
                                loginCalls++;
                                setRootState(() => loggedIn = true);
                              },
                            ),
                          ),
                        );
                      },
                      child: const Text('Open Register'),
                    ),
                  ),
                );
              },
            ),
          ),
        ),
      );

      await tester.tap(find.text('Open Register'));
      await tester.pumpAndSettle();

      await tester.enterText(find.byType(TextField).at(0), 'Mohammed Haqq');
      await tester.enterText(find.byType(TextField).at(1), 'haqq@tapfolio.me');
      await tester.enterText(find.byType(TextField).at(2), 'StrongPass1!');
      await tester.enterText(find.byType(TextField).at(3), 'StrongPass1!');
      await tester.ensureVisible(find.text('Create account'));
      await tester.tap(find.text('Create account'));
      await tester.pumpAndSettle();

      await tester.enterText(find.byType(TextField).first, '123456');
      await tester.tap(find.text('Verify email'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 50));
      expect(find.text('Email verified'), findsOneWidget);

      // Wait for automatic transition (950ms) and verify HOME_DASHBOARD is on top
      await tester.pump(const Duration(milliseconds: 1100));
      await tester.pumpAndSettle();

      expect(loginCalls, 1);
      expect(find.text('HOME_DASHBOARD'), findsOneWidget);
      expect(find.text('Email verified'), findsNothing);
      expect(tester.takeException(), isNull);
    });
  });
}
