import 'package:flutter/material.dart';
import '../../network/teacher_profile_api.dart';
import '../../widgets/school_ui.dart';
import '../profile/account_profile_editor.dart';

class ProfileScreen extends StatelessWidget {
  const ProfileScreen({super.key, required this.api, required this.onLogout});
  final TeacherProfileApi api;
  final Future<void> Function() onLogout;
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const SchoolPageTitle(title: 'Profil')),
    body: SafeArea(
      top: false,
      child: AccountProfileEditor(
        api: api.auth,
        teacher: true,
        onLogout: () {
          onLogout();
        },
      ),
    ),
  );
}
