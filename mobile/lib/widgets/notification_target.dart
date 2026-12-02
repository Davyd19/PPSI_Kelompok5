import 'package:flutter/material.dart';
import '../network/auth_api.dart';
import '../screens/parent/parent_attendance_screen.dart';
import '../screens/parent/parent_counseling_screen.dart';
import '../screens/student/extracurricular_detail_screen.dart';
import '../screens/student/attendance_history_screen.dart';
import '../screens/badge_collection.dart';
import '../screens/ekskul_delegation_screen.dart';

class NotificationTarget extends StatelessWidget {
  const NotificationTarget({
    super.key,
    required this.api,
    required this.target,
    this.parent = false,
  });
  final AuthApi? api;
  final dynamic target;
  final bool parent;
  @override
  Widget build(BuildContext context) {
    if (api == null || target is! Map) return const SizedBox.shrink();
    final kind = target['kind']?.toString();
    final childId = (target['child_id'] as num?)?.toInt();
    final id = (target['id'] as num?)?.toInt();
    final Widget? page = parent
        ? switch (kind) {
            'PRESENSI' => ParentAttendanceScreen(api: api, childId: childId),
            'PENANGANAN' => ParentCounselingScreen(
              api: api,
              childId: childId,
              initialCaseId: id,
            ),
            _ => null,
          }
        : switch (kind) {
            'BADGE' => BadgeCollection(load: api!.badges),
            'EKSKUL' => ExtracurricularDetailScreen(
              api: api,
              ekskulId: id ?? 0,
            ),
            'TUGAS_EKSKUL' => StudentEkskulTasksScreen(api: api!),
            'PRESENSI' => AttendanceHistoryScreen(api: api),
            _ => null,
          };
    if (page == null) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 12),
      child: FilledButton.icon(
        icon: const Icon(Icons.open_in_new),
        label: const Text('Lihat informasi terkait'),
        onPressed: () => Navigator.of(
          context,
        ).push(MaterialPageRoute<void>(builder: (_) => page)),
      ),
    );
  }
}
