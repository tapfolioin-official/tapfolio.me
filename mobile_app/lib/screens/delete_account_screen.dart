import 'package:flutter/material.dart';
import '../core/design_system/design_system.dart';
import '../services/api_service.dart';
import '../services/google_auth_service.dart';

/// DeleteAccountScreen matching the Tapfolio All-Screens design board.
/// Preserves the mandatory Play Store "DELETE" confirmation safety check
/// and real DELETE /api/auth/me backend execution.
class DeleteAccountScreen extends StatefulWidget {
  final VoidCallback onAccountDeleted;

  const DeleteAccountScreen({super.key, required this.onAccountDeleted});

  @override
  State<DeleteAccountScreen> createState() => _DeleteAccountScreenState();
}

class _DeleteAccountScreenState extends State<DeleteAccountScreen> {
  final ApiService _apiService = ApiService();
  final _confirmController = TextEditingController();

  bool _isLoading = false;
  String? _errorMessage;
  bool _confirmed = false;

  @override
  void initState() {
    super.initState();
    _confirmController.addListener(() {
      final val = _confirmController.text.trim().toUpperCase() == 'DELETE';
      if (val != _confirmed) setState(() => _confirmed = val);
    });
  }

  @override
  void dispose() {
    _confirmController.dispose();
    super.dispose();
  }

  Future<void> _handleDeleteAccount() async {
    if (!_confirmed) {
      setState(() => _errorMessage = 'Type DELETE to confirm account deletion.');
      return;
    }

    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    try {
      try {
        await GoogleAuthService.instance.signOut();
      } catch (_) {}

      final result = await _apiService.deleteAccount();
      if (!mounted) return;

      if (result['success'] == true) {
        TfSnackbar.show(context, 'Your account has been permanently deleted.', isSuccess: true);
        widget.onAccountDeleted();
      } else {
        setState(() {
          _errorMessage = result['error'] ?? 'Account deletion failed. Please try again.';
          _isLoading = false;
        });
      }
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _errorMessage = 'An error occurred: $e';
        _isLoading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final bg = TfColors.background(context);
    final textPrimary = TfColors.textPrimary(context);
    final textSecondary = TfColors.textSecondary(context);

    final consequences = [
      'All your data will be removed',
      'Your profile and username will be deleted',
      'Your NFC card links will stop working',
      'You will be logged out of all devices',
    ];

    return Scaffold(
      backgroundColor: bg,
      appBar: AppBar(
        backgroundColor: bg,
        elevation: 0,
        leading: IconButton(
          icon: Icon(Icons.arrow_back_ios_new_rounded, color: textPrimary, size: 19),
          onPressed: () => Navigator.of(context).pop(),
        ),
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          physics: const ClampingScrollPhysics(),
          padding: const EdgeInsets.fromLTRB(24, 8, 24, 32),
          child: TfFadeSlide(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.center,
              children: [
                // Centered warning icon matching board
                Container(
                  width: 68,
                  height: 68,
                  decoration: BoxDecoration(
                    color: TfColors.errorSubtle(context),
                    shape: BoxShape.circle,
                  ),
                  alignment: Alignment.center,
                  child: const Icon(
                    Icons.warning_rounded,
                    color: TfColors.error,
                    size: 36,
                  ),
                ),
                const SizedBox(height: 18),
                Text(
                  'Delete Account',
                  style: TfTypography.display(textPrimary).copyWith(
                    fontSize: 26,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 8),
                Text(
                  'This action is permanent and\ncannot be undone.',
                  textAlign: TextAlign.center,
                  style: TfTypography.body(textSecondary),
                ),
                const SizedBox(height: 28),

                // Clean checklist
                TfElevatedCard(
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
                  child: Column(
                    children: [
                      for (int i = 0; i < consequences.length; i++) ...[
                        if (i > 0) const SizedBox(height: 12),
                        Row(
                          children: [
                            const Icon(
                              Icons.check_rounded,
                              size: 18,
                              color: TfColors.error,
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Text(
                                consequences[i],
                                style: TfTypography.bodyMedium(textPrimary).copyWith(
                                  fontSize: 13.5,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ],
                  ),
                ),

                const SizedBox(height: 24),

                // Confirmation input
                Align(
                  alignment: Alignment.centerLeft,
                  child: Text(
                    'Type DELETE to confirm',
                    style: TfTypography.label(textPrimary),
                  ),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: _confirmController,
                  textCapitalization: TextCapitalization.characters,
                  style: TfTypography.bodyMedium(textPrimary).copyWith(
                    letterSpacing: 1.5,
                    fontWeight: FontWeight.w600,
                  ),
                  decoration: InputDecoration(
                    hintText: 'DELETE',
                    suffixIcon: _confirmed
                        ? const Icon(Icons.check_circle_rounded, color: TfColors.error)
                        : null,
                  ),
                ),

                if (_errorMessage != null) ...[
                  const SizedBox(height: 10),
                  Align(
                    alignment: Alignment.centerLeft,
                    child: Text(
                      _errorMessage!,
                      style: TfTypography.caption(TfColors.error),
                    ),
                  ),
                ],

                const SizedBox(height: 24),

                // Primary crimson Delete Account button
                SizedBox(
                  width: double.infinity,
                  height: 48,
                  child: ElevatedButton(
                    style: ElevatedButton.styleFrom(
                      backgroundColor: _confirmed
                          ? TfColors.error
                          : TfColors.surfaceTertiary(context),
                      foregroundColor: _confirmed
                          ? Colors.white
                          : TfColors.textTertiary(context),
                      elevation: 0,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(12),
                      ),
                    ),
                    onPressed: _isLoading ? null : _handleDeleteAccount,
                    child: _isLoading
                        ? const SizedBox(
                            width: 20,
                            height: 20,
                            child: CircularProgressIndicator(
                              strokeWidth: 2,
                              color: Colors.white,
                            ),
                          )
                        : Text(
                            'Delete Account',
                            style: TfTypography.bodyMedium(
                              _confirmed ? Colors.white : TfColors.textTertiary(context),
                            ).copyWith(fontWeight: FontWeight.w600),
                          ),
                  ),
                ),
                const SizedBox(height: 10),
                TfButton.secondary(
                  label: 'Cancel',
                  expand: true,
                  onPressed: () => Navigator.of(context).pop(),
                ),
                const SizedBox(height: 20),
                Text(
                  'Need help? Contact tapfolio.in@gmail.com',
                  textAlign: TextAlign.center,
                  style: TfTypography.caption(textSecondary),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
