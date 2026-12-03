import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/network/auth_api.dart';
import 'package:mobile/screens/account_home_screen.dart';
import 'package:mobile/services/urgent_notification_service.dart';
import 'navigation_notifications_test.dart' as support;
import 'support/ui_test_fonts.dart';

class _MemorySeenStorage implements UrgentSeenStorage {
  final Map<String, Set<int>> _map = {};

  @override
  Future<Set<int>> readSeenIds(String accountKey) async => {
    ...?_map[accountKey],
  };

  @override
  Future<void> markSeenIds(String accountKey, Iterable<int> ids) async {
    (_map[accountKey] ??= <int>{}).addAll(ids);
  }
}

void main() {
  setUpAll(loadUiTestFonts);

  const channel = MethodChannel('com.kelompok5.mobile/urgent_notifications');

  testWidgets(
    'parent urgent notification triggers Android Notification Bar + dialog once, and periodic poll catches new urgent items',
    (tester) async {
      final osCalls = <MethodCall>[];
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(channel, (call) async {
            osCalls.add(call);
            if (call.method == 'consumeLaunchNotificationId') return null;
            return true;
          });
      addTearDown(
        () => TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
            .setMockMethodCallHandler(channel, null),
      );

      final seen = _MemorySeenStorage();
      var includeSecondUrgent = false;

      final api = await support.apiFor('ORANG_TUA', (req) async {
        if (req.url.path.endsWith('/parent/notifications')) {
          return support.json({
            'unread_count': includeSecondUrgent ? 3 : 2,
            'children': [
              {'id': 2, 'name': 'Budi'},
            ],
            'filter_tabs': [],
            'groups': [
              {
                'group_name': 'Hari Ini',
                'items': [
                  {
                    'id': 101,
                    'title': 'Presensi sekolah tercatat',
                    'description': 'Presensi PAGI tanggal 2026-12-03: HADIR.',
                    'type': 'PRESENSI',
                    'category': 'PRESENSI',
                    'unread': true,
                    'urgent': false,
                    'child_id': 2,
                    'child_name': 'Budi',
                    'time_ago': '07:10',
                  },
                  {
                    'id': 102,
                    'title': 'Laporan pelanggaran telah diverifikasi',
                    'description':
                        'Laporan kejadian anak telah diperiksa. Hubungi wali kelas.',
                    'type': 'PENANGANAN',
                    'category': 'PENANGANAN',
                    'unread': true,
                    'urgent': true,
                    'child_id': 2,
                    'child_name': 'Budi',
                    'time_ago': '08:15',
                    'target': {'kind': 'PENANGANAN', 'id': 5, 'child_id': 2},
                  },
                  if (includeSecondUrgent)
                    {
                      'id': 103,
                      'title': 'Koreksi presensi sekolah',
                      'description': 'Presensi PAGI tanggal 2026-12-03: ALFA.',
                      'type': 'PRESENSI',
                      'category': 'PRESENSI',
                      'unread': true,
                      'urgent': true,
                      'child_id': 2,
                      'child_name': 'Budi',
                      'time_ago': '09:00',
                      'target': {'kind': 'PRESENSI', 'id': 9, 'child_id': 2},
                    },
                ],
              },
            ],
          });
        }
        return support.json({});
      });

      await support.mount(
        tester,
        AccountHomeScreen(
          api: api,
          profile: const AccountProfile('Ibu Budi', 'ortu.uji', [
            'ORANG_TUA',
          ], primaryRole: 'ORANG_TUA'),
          onLogout: () async {},
          seenStorage: seen,
          pollInterval: const Duration(seconds: 30),
        ),
      );

      // Pop-up muncul untuk notifikasi urgent #102, bukan untuk #101 (HADIR).
      expect(find.text('PEMBERITAHUAN PENTING'), findsOneWidget);
      expect(
        find.text('Laporan pelanggaran telah diverifikasi'),
        findsOneWidget,
      );
      expect(find.text('Siswa: Budi'), findsOneWidget);

      final shownOs = osCalls
          .where((c) => c.method == 'showUrgentNotification')
          .toList();
      expect(shownOs, hasLength(1));
      expect((shownOs.first.arguments as Map)['id'], 102);
      expect(
        (shownOs.first.arguments as Map)['title'],
        '[Budi] Laporan pelanggaran telah diverifikasi',
      );

      // Klik "Nanti": dialog tertutup dan tidak muncul ulang pada siklus 30 detik berikutnya.
      await tester.tap(find.text('Nanti'));
      await tester.pumpAndSettle();
      expect(find.text('PEMBERITAHUAN PENTING'), findsNothing);

      await tester.pump(const Duration(seconds: 30));
      await tester.pumpAndSettle();
      expect(find.text('PEMBERITAHUAN PENTING'), findsNothing);

      // Saat ada notifikasi urgent baru (#103 ALFA), cek berkala 30 detik menampilkannya.
      includeSecondUrgent = true;
      await tester.pump(const Duration(seconds: 30));
      await tester.pumpAndSettle();
      expect(find.text('PEMBERITAHUAN PENTING'), findsOneWidget);
      expect(find.text('Koreksi presensi sekolah'), findsOneWidget);
    },
  );

  testWidgets(
    'student tapping Lihat Detail opens detail screen with PENTING badge and counseling target',
    (tester) async {
      var read = false;
      final api = await support.apiFor('SISWA', (req) async {
        if (req.url.path.endsWith('/student/notifications/205')) {
          read = true;
          return support.json({
            'id': 205,
            'title': 'Jadwal konseling terjadwal',
            'description': 'Jadwal pendampingan: 4/12/2026 09.00 WIB.',
            'isi': 'Jadwal pendampingan: 4/12/2026 09.00 WIB.',
            'jenis': 'PENANGANAN',
            'category': 'PENANGANAN',
            'unread': false,
            'urgent': true,
            'date_time': '3 Desember 2026',
            'time': '13:30',
            'target': {'kind': 'PENANGANAN', 'id': 11},
          });
        }
        if (req.url.path.endsWith('/student/notifications')) {
          return support.json({
            'unread_count': read ? 0 : 1,
            'filter_tabs': [],
            'groups': [
              {
                'group_name': 'Hari Ini',
                'items': [
                  {
                    'id': 205,
                    'title': 'Jadwal konseling terjadwal',
                    'description': 'Jadwal pendampingan: 4/12/2026 09.00 WIB.',
                    'type': 'PENANGANAN',
                    'category': 'PENANGANAN',
                    'unread': !read,
                    'urgent': true,
                    'time_ago': '13:30',
                    'target': {'kind': 'PENANGANAN', 'id': 11},
                  },
                ],
              },
            ],
          });
        }
        if (req.url.path.endsWith('/student/counseling')) {
          return support.json({
            'active_cases_count': 0,
            'resolved_cases_count': 0,
            'privacy_banner': 'Privasi Terjamin',
            'active_case': null,
            'resolved_case': null,
          });
        }
        return support.json({});
      });

      await support.mount(
        tester,
        AccountHomeScreen(
          api: api,
          profile: const AccountProfile('Siswa Uji', 'siswa.uji', [
            'SISWA',
          ], primaryRole: 'SISWA'),
          onLogout: () async {},
          seenStorage: _MemorySeenStorage(),
        ),
      );

      expect(find.text('PEMBERITAHUAN PENTING'), findsOneWidget);
      expect(find.text('Jadwal konseling terjadwal'), findsOneWidget);

      await tester.tap(find.text('Lihat Detail'));
      await tester.pumpAndSettle();

      expect(find.text('Detail Notifikasi'), findsOneWidget);
      expect(find.text('PENTING'), findsOneWidget);
      expect(find.text('Lihat informasi terkait'), findsOneWidget);

      await tester.tap(find.text('Lihat informasi terkait'));
      await tester.pumpAndSettle();
      expect(find.text('Status Konseling'), findsOneWidget);
    },
  );
}
