import 'dart:io';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:package_info_plus/package_info_plus.dart';
import '../../core/api/api_client.dart';
import '../../core/api/api_endpoints.dart';
import '../../core/design_system/design_system.dart';
import '../../core/motion/app_motion.dart';
import '../../core/storage/local_storage.dart';

/// DiagnosticsScreen matching the Tapfolio All-Screens design board:
/// centered health badge, clean system info rows, and Run Diagnostics button.
class DiagnosticsScreen extends StatefulWidget {
  const DiagnosticsScreen({super.key});

  @override
  State<DiagnosticsScreen> createState() => _DiagnosticsScreenState();
}

class _DiagnosticsScreenState extends State<DiagnosticsScreen> {
  final ApiClient _apiClient = ApiClient();
  final LocalStorage _storage = LocalStorage();

  bool _loading = true;
  String _appVersion = '1.1.0';
  String _buildNumber = '2';
  String _packageName = 'com.tapfolio.app';
  bool _apiReachable = false;
  String _serverStatus = 'Checking...';

  @override
  void initState() {
    super.initState();
    _runDiagnostics();
  }

  Future<void> _runDiagnostics() async {
    setState(() => _loading = true);

    try {
      final info = await PackageInfo.fromPlatform();
      _appVersion = info.version;
      _buildNumber = info.buildNumber;
      _packageName = info.packageName;
    } catch (_) {}

    try {
      final response = await _apiClient.sendRequest(
        'GET',
        ApiEndpoints.version,
        authenticated: false,
      );
      _apiReachable = response.statusCode == 200;
      _serverStatus = _apiReachable ? 'Connected (200)' : 'Error (${response.statusCode})';
    } catch (_) {
      _apiReachable = false;
      _serverStatus = 'Offline / Unreachable';
    }

    if (mounted) setState(() => _loading = false);
  }

  String get _platformLabel {
    if (kIsWeb) return 'Web';
    if (Platform.isIOS) return 'iOS ${Platform.operatingSystemVersion.split(' ').first}';
    if (Platform.isAndroid) return 'Android ${Platform.operatingSystemVersion}';
    if (Platform.isMacOS) return 'macOS';
    return Platform.operatingSystem;
  }

  String get _buildMode {
    if (kReleaseMode) return 'Release';
    if (kProfileMode) return 'Profile';
    return 'Debug';
  }

  @override
  Widget build(BuildContext context) {
    final bg = TfColors.surfaceSecondary(context);
    final textPrimary = TfColors.textPrimary(context);
    final textSecondary = TfColors.textSecondary(context);

    return Scaffold(
      backgroundColor: bg,
      appBar: AppBar(
        backgroundColor: TfColors.background(context),
        elevation: 0,
        title: Text('Diagnostics', style: TfTypography.titleMd(textPrimary)),
        leading: IconButton(
          icon: Icon(Icons.arrow_back_ios_new_rounded, color: textPrimary, size: 19),
          onPressed: () => Navigator.pop(context),
        ),
        bottom: PreferredSize(
          preferredSize: const Size.fromHeight(1),
          child: Container(height: 1, color: TfColors.border(context)),
        ),
      ),
      body: _loading
          ? const Center(
              child: CircularProgressIndicator(strokeWidth: 2, color: TfColors.primary),
            )
          : SingleChildScrollView(
              physics: const ClampingScrollPhysics(),
              padding: const EdgeInsets.all(20),
              child: TfFadeSlide(
                child: Column(
                  children: [
                    // Health summary card matching board
                    TfElevatedCard(
                      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 24),
                      child: Column(
                        children: [
                          _apiReachable
                              ? const TfSuccessCheck(
                                  size: 56,
                                  color: TfColors.successDot,
                                  triggerHaptic: false,
                                )
                              : Container(
                                  width: 56,
                                  height: 56,
                                  decoration: BoxDecoration(
                                    color: TfColors.errorSubtle(context),
                                    shape: BoxShape.circle,
                                  ),
                                  alignment: Alignment.center,
                                  child: const Icon(
                                    Icons.error_outline_rounded,
                                    color: TfColors.error,
                                    size: 30,
                                  ),
                                ),
                          const SizedBox(height: 14),
                          Text(
                            _apiReachable ? 'All Systems Healthy' : 'Connection Issue',
                            style: TfTypography.titleMd(textPrimary).copyWith(fontSize: 18),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            _apiReachable
                                ? 'Everything is running smoothly.'
                                : 'Could not reach Tapfolio servers.',
                            style: TfTypography.caption(textSecondary),
                          ),
                        ],
                      ),
                    ),

                    const SizedBox(height: 18),

                    // Clean key/value system rows
                    TfElevatedCard(
                      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
                      child: Column(
                        children: [
                          _kvRow(context, 'App Version', '$_appVersion+$_buildNumber'),
                          Divider(height: 1, color: TfColors.border(context)),
                          _kvRow(context, 'Package ID', _packageName),
                          Divider(height: 1, color: TfColors.border(context)),
                          _kvRow(context, 'Build Mode', _buildMode),
                          Divider(height: 1, color: TfColors.border(context)),
                          _kvRow(context, 'Platform', _platformLabel),
                          Divider(height: 1, color: TfColors.border(context)),
                          _kvRow(
                            context,
                            'API Status',
                            _serverStatus,
                            valueColor: _apiReachable ? TfColors.success : TfColors.error,
                          ),
                          Divider(height: 1, color: TfColors.border(context)),
                          _kvRow(
                            context,
                            'Session Token',
                            _storage.isAuthenticated ? 'Active' : 'Signed out',
                          ),
                        ],
                      ),
                    ),

                    const SizedBox(height: 22),

                    // Run Diagnostics button
                    TfButton.secondary(
                      label: 'Run Diagnostics',
                      icon: Icons.refresh_rounded,
                      expand: true,
                      onPressed: _runDiagnostics,
                    ),
                  ],
                ),
              ),
            ),
    );
  }

  Widget _kvRow(BuildContext context, String label, String value, {Color? valueColor}) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 13),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(label, style: TfTypography.body(TfColors.textSecondary(context))),
          Flexible(
            child: Text(
              value,
              textAlign: TextAlign.right,
              overflow: TextOverflow.ellipsis,
              style: TfTypography.bodyMedium(
                valueColor ?? TfColors.textPrimary(context),
              ).copyWith(fontWeight: FontWeight.w600),
            ),
          ),
        ],
      ),
    );
  }
}
