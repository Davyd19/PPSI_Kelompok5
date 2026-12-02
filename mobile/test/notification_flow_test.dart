import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:mobile/screens/student/notifications_screen.dart';
import 'package:mobile/screens/account_home_screen.dart';
import 'package:mobile/network/auth_api.dart';
import 'package:mobile/screens/student/notification_detail_screen.dart';
import 'package:mobile/screens/parent/parent_notifications_screen.dart';
import 'package:mobile/widgets/notification_target.dart';
import 'navigation_notifications_test.dart' as support;
import 'support/ui_test_fonts.dart';

Map<String, dynamic> notice({String kind = 'BADGE', int? child}) => {
  'id': 91,
  'title': 'Pemberitahuan pengujian',
  'description': 'Isi pemberitahuan',
  'isi': 'Isi pemberitahuan',
  'type': kind,
  'jenis': kind,
  'category': kind,
  'unread': true,
  'child_id': child,
  'child_name': child == null ? null : 'Budi',
  'date_time': '2 Desember 2026',
  'time': '17:10',
  'target': {'kind': kind, 'id': 7, if (child != null) 'child_id': child},
};
Map<String, dynamic> inbox({
  String kind = 'BADGE',
  int? child,
  bool unread = true,
}) => {
  'unread_count': unread ? 1 : 0,
  'children': [
    {'id': 1, 'name': 'Ani'},
    {'id': 2, 'name': 'Budi'},
  ],
  'filter_tabs': [
    {'key': 'all', 'label': 'Semua'},
    {'key': kind, 'label': kind},
  ],
  'groups': [
    {
      'group_name': 'Hari Ini',
      'items': [
        {...notice(kind: kind, child: child), 'unread': unread},
      ],
    },
  ],
};
http.Response unavailable([int status = 404]) => http.Response(
  jsonEncode({
    'error': {'code': 'NOT_FOUND', 'message': 'Informasi tidak tersedia.'},
  }),
  status,
  headers: {'content-type': 'application/json'},
);

void main() {
  setUpAll(loadUiTestFonts);
  testWidgets(
    'student list to detail to badge search and back refreshes unread state',
    (tester) async {
      var read = false;
      final api = await support.apiFor('SISWA', (req) async {
        if (req.url.path.endsWith('/badges')) return support.json([]);
        if (req.url.path.endsWith('/notifications/91')) {
          read = true;
          return support.json(notice());
        }
        return support.json(inbox(unread: !read));
      });
      await support.mount(tester, NotificationsScreen(api: api));
      await tester.tap(find.text('Pemberitahuan pengujian'));
      await tester.pumpAndSettle();
      expect(find.text('Detail Notifikasi'), findsOneWidget);
      expect(
        tester.getTopLeft(find.text('Isi pemberitahuan')).dy,
        lessThan(tester.getTopLeft(find.text('Lihat informasi terkait')).dy),
      );
      await tester.tap(find.text('Lihat informasi terkait'));
      await tester.pumpAndSettle();
      expect(find.text('Koleksi Badge'), findsOneWidget);
      await tester.enterText(find.byType(TextField), 'Rajin');
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      await tester.tap(find.byIcon(Icons.arrow_back).last);
      await tester.pumpAndSettle();
      expect(find.text('Detail Notifikasi'), findsOneWidget);
      await tester.tap(find.byIcon(Icons.arrow_back).last);
      await tester.pumpAndSettle();
      expect(find.text('0 Notifikasi Baru'), findsOneWidget);
    },
  );

  testWidgets(
    'parent detail and related page retain selected child then return with filter',
    (tester) async {
      final sent = <http.Request>[];
      final api = await support.apiFor('ORANG_TUA', (req) async {
        sent.add(req);
        if (req.url.path.endsWith('/notifications/91')) {
          return support.json(notice(kind: 'PRESENSI', child: 2));
        }
        if (req.url.path.contains('/attendance')) return support.json({});
        return support.json(inbox(kind: 'PRESENSI', child: 2));
      });
      await support.mount(tester, ParentNotificationsScreen(api: api));
      await tester.tap(find.text('Semua anak'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Budi').last);
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), 'pengujian');
      await tester.pumpAndSettle();
      await tester.tap(find.text('Pemberitahuan pengujian'));
      await tester.pumpAndSettle();
      expect(sent.last.url.queryParameters['child_id'], '2');
      expect(find.text('Siswa: Budi'), findsOneWidget);
      await tester.tap(find.text('Lihat informasi terkait'));
      await tester.pumpAndSettle();
      expect(sent.last.url.queryParameters['child_id'], '2');
      expect(tester.takeException(), isNull);
      await tester.tap(find.byIcon(Icons.arrow_back).last);
      await tester.pumpAndSettle();
      await tester.tap(find.byIcon(Icons.arrow_back).last);
      await tester.pumpAndSettle();
      expect(sent.last.url.queryParameters['child_id'], '2');
      expect(
        tester.widget<TextField>(find.byType(TextField)).controller!.text,
        'pengujian',
      );
    },
  );

  for (final parent in [false, true]) {
    testWidgets(
      '${parent ? 'parent' : 'student'} detail failure retries without false success',
      (tester) async {
        var fail = true;
        final api = await support.apiFor(
          parent ? 'ORANG_TUA' : 'SISWA',
          (req) async => fail ? unavailable() : support.json(notice()),
        );
        await support.mount(
          tester,
          parent
              ? ParentNotificationDetailScreen(
                  api: api,
                  notificationId: 91,
                  childId: 2,
                )
              : NotificationDetailScreen(api: api, notificationId: 91),
        );
        expect(find.textContaining('Informasi tidak tersedia'), findsWidgets);
        expect(find.text('Lihat informasi terkait'), findsNothing);
        fail = false;
        await tester.tap(find.textContaining('Coba').first);
        await tester.pumpAndSettle();
        expect(find.text('Pemberitahuan pengujian'), findsOneWidget);
        expect(tester.takeException(), isNull);
      },
    );
  }

  for (final target in [
    null,
    {'kind': 'UNKNOWN'},
    {'kind': 'EKSKUL', 'id': 0},
    {'kind': 'EKSKUL', 'id': 'invalid'},
  ]) {
    testWidgets(
      'unsupported or invalid destination $target has no dead action',
      (tester) async {
        final api = await support.apiFor(
          'SISWA',
          (_) async => support.json({}),
        );
        await support.mount(
          tester,
          Scaffold(
            body: NotificationTarget(api: api, target: target),
          ),
        );
        expect(find.text('Lihat informasi terkait'), findsNothing);
        expect(tester.takeException(), isNull);
      },
    );
  }

  for (final entry in [
    (false, 'EKSKUL'),
    (false, 'PRESENSI'),
    (false, 'TUGAS_EKSKUL'),
    (true, 'PRESENSI'),
    (true, 'PENANGANAN'),
  ]) {
    testWidgets(
      'destination ${entry.$1}/${entry.$2} has material and returns when data inaccessible',
      (tester) async {
        final api = await support.apiFor(
          entry.$1 ? 'ORANG_TUA' : 'SISWA',
          (_) async => unavailable(),
        );
        await support.mount(
          tester,
          Scaffold(
            body: NotificationTarget(
              api: api,
              parent: entry.$1,
              target: {'kind': entry.$2, 'id': 7, 'child_id': 2},
            ),
          ),
        );
        await tester.tap(find.text('Lihat informasi terkait'));
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
        expect(find.textContaining('Informasi tidak tersedia'), findsWidgets);
        await tester.tap(find.byIcon(Icons.arrow_back).last);
        await tester.pumpAndSettle();
        expect(find.text('Lihat informasi terkait'), findsOneWidget);
      },
    );
  }

  testWidgets('failed mark-all retains unread and does not show success', (
    tester,
  ) async {
    final api = await support.apiFor(
      'SISWA',
      (req) async =>
          req.method == 'POST' ? unavailable(500) : support.json(inbox()),
    );
    await support.mount(tester, NotificationsScreen(api: api));
    await tester.tap(find.text('Tandai semua dibaca'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Gagal menandai'), findsOneWidget);
    expect(find.text('Semua notifikasi ditandai dibaca'), findsNothing);
    expect(find.text('1 Notifikasi Baru'), findsOneWidget);
  });
  testWidgets('bell count refreshes after reading and leaving inbox', (
    tester,
  ) async {
    var read = false;
    final api = await support.apiFor('SISWA', (req) async {
      if (req.url.path.endsWith('/notifications/91')) {
        read = true;
        return support.json(notice());
      }
      if (req.url.path.endsWith('/notifications')) {
        return support.json(inbox(unread: !read));
      }
      if (req.url.path.contains('ekskul-tugas')) {
        return support.json({'pertemuan': [], 'pendaftaran': []});
      }
      return support.json({});
    });
    await support.mount(
      tester,
      AccountHomeScreen(
        api: api,
        profile: const AccountProfile('Siswa', 'uji', [
          'SISWA',
        ], primaryRole: 'SISWA'),
        onLogout: () async {},
      ),
    );
    await tester.tap(find.byTooltip('Notifikasi, 1 belum dibaca'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Pemberitahuan pengujian'));
    await tester.pumpAndSettle();
    await tester.tap(find.byIcon(Icons.arrow_back).last);
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Kembali ke Beranda'));
    await tester.pumpAndSettle();
    expect(find.byTooltip('Notifikasi, 1 belum dibaca'), findsNothing);
    expect(find.byTooltip('Notifikasi'), findsOneWidget);
  });
  for (final parent in [false, true]) {
    testWidgets('inbox network error retries for parent=$parent', (
      tester,
    ) async {
      var fail = true;
      final api = await support.apiFor(parent ? 'ORANG_TUA' : 'SISWA', (
        _,
      ) async {
        if (fail) throw http.ClientException('Koneksi pengujian terputus');
        return support.json({
          'unread_count': 0,
          'filter_tabs': [],
          'groups': [],
        });
      });
      await support.mount(
        tester,
        parent
            ? ParentNotificationsScreen(api: api)
            : NotificationsScreen(api: api),
      );
      expect(find.textContaining('Server tidak dapat dihubungi'), findsWidgets);
      fail = false;
      await tester.tap(find.textContaining('Coba').first);
      await tester.pumpAndSettle();
      expect(find.textContaining('Belum ada notifikasi'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  }
  testWidgets(
    'badge destination retry supports enlarged text and keyboard on small screen',
    (tester) async {
      var fail = true;
      final api = await support.apiFor(
        'SISWA',
        (_) async => fail ? unavailable(500) : support.json([]),
      );
      await support.mount(
        tester,
        Scaffold(
          body: NotificationTarget(api: api, target: const {'kind': 'BADGE'}),
        ),
      );
      await tester.tap(find.text('Lihat informasi terkait'));
      await tester.pumpAndSettle();
      expect(find.textContaining('Informasi tidak tersedia'), findsOneWidget);
      fail = false;
      await tester.tap(find.text('Coba lagi'));
      await tester.pumpAndSettle();
      tester.view.physicalSize = const Size(360, 740);
      tester.platformDispatcher.textScaleFactorTestValue = 1.3;
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      tester.view.viewInsets = const FakeViewPadding(bottom: 280);
      addTearDown(tester.view.resetViewInsets);
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), 'Hadir');
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    },
  );
}
