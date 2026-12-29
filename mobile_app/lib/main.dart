import 'dart:ui';
import 'package:flutter/material.dart';
import 'core/design_system/design_system.dart';
import 'core/motion/app_motion.dart';
import 'services/api_service.dart';
import 'services/deep_link_service.dart';
import 'services/push_notification_service.dart';
import 'services/quick_action_service.dart';
import 'core/widget/tapfolio_widget_service.dart';
import 'core/widget/widget_deep_link_handler.dart';
import 'screens/login_screen.dart';
import 'screens/main_navigation_shell.dart';
import 'screens/profile_setup_screen.dart';
import 'screens/splash_screen.dart';
import 'screens/connect_screen.dart';
import 'screens/connections_screen.dart';
import 'screens/public_profile_screen.dart';
import 'screens/diagnostics/diagnostics_screen.dart';

final GlobalKey<NavigatorState> navigatorKey = GlobalKey<NavigatorState>();

void main() async {
  WidgetsFlutterBinding.ensureInitialized();

  // Print active API URL
  debugPrint('[MAIN] Active API URL: ${ApiService().baseUrl}');

  // Global Flutter Error Catcher
  FlutterError.onError = (details) {
    debugPrint(
      '[FLUTTER CRITICAL ERROR] Exception: ${details.exceptionAsString()}',
    );
    debugPrint('[FLUTTER CRITICAL ERROR] StackTrace: ${details.stack}');
  };

  // Global Platform Error Catcher
  PlatformDispatcher.instance.onError = (error, stack) {
    debugPrint('[PLATFORM CRITICAL ERROR] Error: ${error.toString()}');
    debugPrint('[PLATFORM CRITICAL ERROR] StackTrace: $stack');
    return true;
  };

  // Custom ErrorWidget Builder — renders exception details clearly
  ErrorWidget.builder = (FlutterErrorDetails details) {
    return Material(
      color: const Color(0xFF0F172A),
      child: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(16.0),
          child: SingleChildScrollView(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Row(
                  children: [
                    Icon(Icons.error_outline, color: Colors.redAccent, size: 28),
                    SizedBox(width: 8),
                    Text(
                      'Flutter Render Exception',
                      style: TextStyle(color: Colors.redAccent, fontSize: 16, fontWeight: FontWeight.bold),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                Text(
                  details.exceptionAsString(),
                  style: const TextStyle(color: Colors.white, fontSize: 13, fontWeight: FontWeight.w600),
                ),
                const SizedBox(height: 12),
                Text(
                  details.stack.toString(),
                  style: const TextStyle(color: Colors.white70, fontSize: 10, fontFamily: 'monospace'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  };

  // Load stored JWT from SharedPreferences before anything else
  try {
    final apiService = ApiService();
    await apiService.init();
  } catch (e) {
    debugPrint('[MAIN] ApiService init error: $e');
  }

  // Render the UI immediately — never block on optional services
  runApp(const MyApp());

  // Initialize optional services in the background (non-blocking)
  try {
    PushNotificationService().init();
  } catch (e) {
    debugPrint('[MAIN] PushNotificationService init error: $e');
  }

  try {
    TapfolioWidgetService().init();
  } catch (e) {
    debugPrint('[MAIN] TapfolioWidgetService init error: $e');
  }

  try {
    QuickActionService().init();
  } catch (e) {
    debugPrint('[MAIN] QuickActionService init error: $e');
  }

  try {
    DeepLinkService().captureInitialLink();
  } catch (e) {
    debugPrint('[MAIN] DeepLinkService captureInitialLink error: $e');
  }
}

class MyApp extends StatefulWidget {
  const MyApp({super.key});

  @override
  State<MyApp> createState() => _MyAppState();
}

class _MyAppState extends State<MyApp> {
  final ApiService _apiService = ApiService();
  bool _showSplash = true;
  bool _checkingAuth = true;
  bool _isAuthenticated = false;
  bool _needsProfileSetup = false;

  @override
  void initState() {
    super.initState();
    _checkInitialAuth();
  }

  Future<void> _checkInitialAuth() async {
    debugPrint('[TRACE] _checkInitialAuth() started.');
    try {
      // Short-circuit: if no JWT is stored, we're definitely not authenticated
      if (!_apiService.isAuthenticated) {
        debugPrint(
          '[TRACE] _checkInitialAuth: No stored JWT — skipping getMe, showing login.',
        );
        setState(() {
          _isAuthenticated = false;
          _checkingAuth = false;
        });
      } else {
        debugPrint(
          '[TRACE] _checkInitialAuth: JWT present — entering shell immediately and validating in background.',
        );
        // Never block SplashScreen on network latency; validate session in background.
        if (mounted) {
          setState(() {
            _isAuthenticated = true;
            _checkingAuth = false;
          });
        }
        // Validate the stored JWT against the server asynchronously
        final user = await _apiService.getMe().timeout(
          const Duration(seconds: 8),
          onTimeout: () => null,
        );
        debugPrint(
          '[TRACE] _checkInitialAuth: background getMe user result = ${user?.email}',
        );
        if (user != null) {
          if (mounted) {
            setState(() {
              _needsProfileSetup = !user.profileReady;
            });
          }
          PushNotificationService().registerToken();
        } else if (!_apiService.isAuthenticated && mounted) {
          // Only log out if server explicitly invalidated/cleared the JWT (e.g., 401)
          debugPrint(
            '[TRACE] _checkInitialAuth: JWT invalidated — redirecting to LoginScreen.',
          );
          _handleLogout();
        }
      }
    } catch (e, stack) {
      debugPrint('[EXCEPTION] Initial check error: $e\n$stack');
      if (mounted) {
        setState(() {
          _isAuthenticated = false;
          _checkingAuth = false;
        });
      }
    }
    // Init deep link service after build so navigator is ready
    WidgetsBinding.instance.addPostFrameCallback((_) {
      DeepLinkService().init(navigatorKey);
    });
  }

  Future<void> _handleLoginSuccess() async {
    debugPrint(
      '[TRACE] _handleLoginSuccess() triggered. Checking server-authoritative profileReady flag.',
    );
    bool needsSetup = false;
    try {
      final user = await _apiService.getMe().timeout(
        const Duration(seconds: 6),
        onTimeout: () => null,
      );
      if (user != null) {
        needsSetup = !user.profileReady;
      }
    } catch (_) {}

    if (!mounted) return;
    setState(() {
      _isAuthenticated = true;
      _needsProfileSetup = needsSetup;
    });
    if (!needsSetup) {
      WidgetDeepLinkHandler().resumePendingRoute();
    }
  }

  void _handleSetupComplete() {
    if (!mounted) return;
    setState(() {
      _needsProfileSetup = false;
    });
    WidgetDeepLinkHandler().resumePendingRoute();
  }

  void _handleLogout() {
    debugPrint(
      '[TRACE] _handleLogout() triggered. Clearing widget data and showing LoginScreen.',
    );
    TapfolioWidgetService().clearWidgetData();
    setState(() {
      _isAuthenticated = false;
      _needsProfileSetup = false;
    });
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Tapfolio',
      debugShowCheckedModeBanner: false,
      navigatorKey: navigatorKey,
      themeMode: ThemeMode.light,
      theme: TfTheme.light(),
      darkTheme: TfTheme.dark(),
      onGenerateRoute: (settings) {
        if (settings.name == '/public-profile') {
          final username = settings.arguments as String? ?? '';
          return MaterialPageRoute(
            builder: (_) => PublicProfileScreen(username: username),
          );
        }
        if (settings.name == '/connect') {
          final username = settings.arguments as String? ?? '';
          return MaterialPageRoute(
            builder: (_) => ConnectScreen(username: username),
          );
        }
        if (settings.name == '/connections') {
          return MaterialPageRoute(builder: (_) => const ConnectionsScreen());
        }
        if (settings.name == '/login') {
          return MaterialPageRoute(
            builder: (_) => LoginScreen(
              onLoginSuccess: () {
                setState(() {
                  _isAuthenticated = true;
                });
                navigatorKey.currentState?.popUntil((r) => r.isFirst);
              },
            ),
          );
        }
        if (settings.name == '/diagnostics') {
          return MaterialPageRoute(builder: (_) => const DiagnosticsScreen());
        }
        return null;
      },
      home: _buildHome(),
    );
  }

  Widget _buildHome() {
    final Widget activeChild;
    if (_showSplash) {
      activeChild = SplashScreen(
        key: const ValueKey('splash'),
        isInitializing: _checkingAuth,
        onComplete: () {
          if (mounted) {
            setState(() {
              _showSplash = false;
            });
          }
        },
      );
    } else if (_checkingAuth) {
      activeChild = Scaffold(
        key: const ValueKey('auth-loading'),
        backgroundColor: TfColors.background(context),
        body: const Center(
          child: CircularProgressIndicator(
            strokeWidth: 2,
            color: TfColors.primary,
          ),
        ),
      );
    } else if (_isAuthenticated && _needsProfileSetup) {
      activeChild = KeyedSubtree(
        key: const ValueKey('profile-setup'),
        child: ProfileSetupScreen(
          onSetupComplete: _handleSetupComplete,
          onLogout: _handleLogout,
        ),
      );
    } else if (_isAuthenticated) {
      activeChild = KeyedSubtree(
        key: const ValueKey('shell'),
        child: MainNavigationShell(onLogout: _handleLogout),
      );
    } else {
      activeChild = KeyedSubtree(
        key: const ValueKey('login'),
        child: LoginScreen(onLoginSuccess: _handleLoginSuccess),
      );
    }

    return AnimatedSwitcher(
      duration: TfMotionConfig.resolve(context, TfMotionDurations.page),
      switchInCurve: TfMotionCurves.enter,
      switchOutCurve: TfMotionCurves.exit,
      child: activeChild,
    );
  }
}
