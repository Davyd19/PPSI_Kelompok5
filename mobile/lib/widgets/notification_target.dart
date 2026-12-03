import 'package:flutter/material.dart';
import '../network/auth_api.dart';
import '../screens/parent/parent_attendance_screen.dart';
import '../screens/parent/parent_counseling_screen.dart';
import '../screens/student/extracurricular_detail_screen.dart';
import '../screens/student/attendance_history_screen.dart';
import '../screens/student/counseling_status_screen.dart';
import '../screens/badge_collection.dart';
import '../screens/ekskul_delegation_screen.dart';
import '../screens/student/achievement_submissions_screen.dart';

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
    final childId = _positiveId(target['child_id']);
    final id = _positiveId(target['id']);
    if (parent && childId == null) return const SizedBox.shrink();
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
            'PENGAJUAN_PRESTASI' when id != null =>
              AchievementSubmissionsScreen(api: api, initialId: id),
            'BADGE' => Scaffold(
              appBar: AppBar(title: const Text('Koleksi Badge')),
              body: BadgeCollection(load: api!.badges),
            ),
            'EKSKUL' when id != null => ExtracurricularDetailScreen(
              api: api,
              ekskulId: id,
            ),
            'TUGAS_EKSKUL' => StudentEkskulTasksScreen(api: api!),
            'PRESENSI' => AttendanceHistoryScreen(api: api),
            'PENANGANAN' => CounselingStatusScreen(api: api),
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

int? _positiveId(dynamic value) {
  final parsed = int.tryParse(value?.toString() ?? '');
  return parsed != null && parsed > 0 ? parsed : null;
}
