import 'package:flutter/material.dart';
import '../../network/auth_api.dart';
import '../../widgets/school_attendance_history.dart';

class ParentAttendanceScreen extends StatelessWidget {
  const ParentAttendanceScreen({
    super.key,
    this.api,
    this.onBack,
    this.childId,
  });
  final AuthApi? api;
  final VoidCallback? onBack;
  final int? childId;
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: onBack != null
        ? null
        : AppBar(title: const Text('Rekap Presensi Anak')),
    body: SchoolAttendanceHistory(api: api, parent: true, childId: childId),
  );
}
