import 'package:flutter/material.dart';
import '../../network/auth_api.dart';
import '../../widgets/school_attendance_history.dart';

class AttendanceHistoryScreen extends StatelessWidget {
  const AttendanceHistoryScreen({super.key, this.api, this.onBack});
  final AuthApi? api;
  final VoidCallback? onBack;
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: onBack != null
        ? null
        : AppBar(title: const Text('Riwayat Presensi')),
    body: SchoolAttendanceHistory(api: api, parent: false),
  );
}
