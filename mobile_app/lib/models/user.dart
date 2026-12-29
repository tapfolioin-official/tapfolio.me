import '../core/utils/safe_cast.dart';
import 'profile.dart';

class User {
  final int id;
  final String name;
  final String email;
  final bool profileReady;
  final Profile? profile;

  User({
    required this.id,
    required this.name,
    required this.email,
    this.profileReady = true,
    this.profile,
  });

  factory User.fromJson(Map<String, dynamic>? json) {
    if (json == null) {
      return User(id: 0, name: '', email: '', profileReady: true);
    }
    return User(
      id: json['id'] as int? ?? 0,
      name: json['name'] as String? ?? '',
      email: json['email'] as String? ?? '',
      // Default to true only when absent in legacy cached JSON so existing
      // accounts aren't trapped; server explicitly returns false for new users.
      profileReady: json['profileReady'] is bool ? json['profileReady'] as bool : true,
      profile: json['profile'] != null ? Profile.fromJson(asMap(json['profile'])) : null,
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'name': name,
      'email': email,
      'profileReady': profileReady,
      'profile': profile?.toJson(),
    };
  }
}
