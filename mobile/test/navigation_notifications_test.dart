import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile/network/auth_api.dart';
import 'package:mobile/network/kasus_api.dart';
import 'package:mobile/screens/account_home_screen.dart';
import 'package:mobile/screens/parent/parent_notifications_screen.dart';
import 'package:mobile/screens/pembina_screen.dart';
import 'package:mobile/screens/kasus/open_handling_screen.dart';
import 'package:mobile/theme.dart';
import 'support/ui_test_fonts.dart';

class _Storage implements SessionStorage {
  String? value;
  @override
  Future<String?> read() async => value;
  @override
  Future<void> write(String v) async {
    value = v;
  }
}

http.Response json(Object? data) => http.Response(
  jsonEncode({'data': data}),
  200,
  headers: {'content-type': 'application/json; charset=utf-8'},
);
Future<AuthApi> apiFor(
  String role,
  Future<http.Response> Function(http.Request) handler,
) async {
  final api = AuthApi(
    storage: _Storage(),
    client: MockClient((req) async {
      if (req.url.path.endsWith('/auth/login')) {
        return json({
          'access_token': 'access-test',
          'refresh_token': 'refresh-test',
          'user': {
            'name': 'Akun Uji',
            'identitas_login': 'uji',
            'primary_role': role,
            'available_roles': [role],
          },
        });
      }
      return handler(req);
    }),
  );
  await api.login('uji', ['Test', '12345!'].join(''));
  return api;
}

Future<void> mount(WidgetTester tester, Widget page) async {
  tester.view.devicePixelRatio = 1;
  tester.view.physicalSize = const Size(390, 844);
  addTearDown(tester.view.resetDevicePixelRatio);
  addTearDown(tester.view.resetPhysicalSize);
  await tester.pumpWidget(MaterialApp(theme: appTheme, home: page));
  await tester.pumpAndSettle();
}

void main() {
  setUpAll(loadUiTestFonts);
  testWidgets(
    'student navbar has five destinations including badges and notifications remain in the bell',
    (tester) async {
      final api = await apiFor('SISWA', (req) async {
        if (req.url.path.endsWith('/badges')) return json([]);
        if (req.url.path.endsWith('/notifications')) {
          return json({'unread_count': 2, 'filter_tabs': [], 'groups': []});
        }
        if (req.url.path.contains('ekskul-tugas')) {
          return json({'pertemuan': [], 'pendaftaran': []});
        }
        if (req.url.path.endsWith('/extracurriculars')) {
          return json({
            'summary': {'enrolled_count': 0, 'academic_year': '2026/2027'},
            'categories': [],
            'items': [],
          });
        }
        return json({});
      });
      await mount(
        tester,
        AccountHomeScreen(
          api: api,
          profile: const AccountProfile('Siswa', 'uji', [
            'SISWA',
          ], primaryRole: 'SISWA'),
          onLogout: () async {},
        ),
      );
      final tabs = tester
          .widgetList<NavigationDestination>(find.byType(NavigationDestination))
          .map((w) => w.label)
          .toList();
      expect(tabs, ['Beranda', 'Riwayat', 'Ekskul', 'Badge', 'Profil']);
      await tester.tap(find.widgetWithText(NavigationDestination, 'Badge'));
      await tester.pumpAndSettle();
      expect(find.text('Belum ada badge untuk ditampilkan.'), findsOneWidget);
      expect(find.byType(NavigationBar), findsOneWidget);
      expect(
        tester.widget<NavigationBar>(find.byType(NavigationBar)).selectedIndex,
        3,
      );
      await tester.tap(find.widgetWithText(NavigationDestination, 'Beranda'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Koleksi Badge'));
      await tester.pumpAndSettle();
      expect(
        tester.widget<NavigationBar>(find.byType(NavigationBar)).selectedIndex,
        3,
      );
      expect(find.byTooltip('Notifikasi, 2 belum dibaca'), findsOneWidget);
      await tester.tap(find.widgetWithText(NavigationDestination, 'Ekskul'));
      await tester.pumpAndSettle();
      expect(find.text('Ekstrakurikuler'), findsWidgets);
      await tester.tap(find.byTooltip('Notifikasi, 2 belum dibaca'));
      await tester.pumpAndSettle();
      expect(find.byType(NavigationBar), findsNothing);
      expect(find.byTooltip('Kembali ke Beranda'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );
  testWidgets('parent child selector scopes mark-all to the selected child', (
    tester,
  ) async {
    final sent = <http.Request>[];
    final api = await apiFor('ORANG_TUA', (req) async {
      sent.add(req);
      return json({
        'children': [
          {'id': 1, 'name': 'Ani'},
          {'id': 2, 'name': 'Budi'},
        ],
        'unread_count': 0,
        'filter_tabs': [],
        'groups': [],
      });
    });
    await mount(tester, ParentNotificationsScreen(api: api));
    await tester.tap(find.text('Semua anak'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Budi').last);
    await tester.pumpAndSettle();
    expect(sent.last.url.queryParameters['child_id'], '2');
    final mark = find.textContaining('Tandai');
    expect(mark, findsWidgets);
    await tester.tap(mark.first);
    await tester.pumpAndSettle();
    final post = sent.where((r) => r.method == 'POST').last;
    expect(post.url.queryParameters['child_id'], '2');
    expect(tester.takeException(), isNull);
  });
  testWidgets(
    'club identity appears once and periods are chosen inside club detail',
    (tester) async {
      final api = await apiFor(
        'GURU',
        (req) async => json({
          'activities': [
            {
              'id': 1,
              'id_ekskul': 10,
              'nama': 'Pramuka',
              'tahun_ajaran': '2025/2026',
              'anggota_aktif': 3,
              'status_pendaftaran': 'DITUTUP',
            },
            {
              'id': 2,
              'id_ekskul': 10,
              'nama': 'Pramuka',
              'tahun_ajaran': '2026/2027',
              'anggota_aktif': 5,
              'status_pendaftaran': 'DIBUKA',
            },
          ],
          'sessions_today': [],
        }),
      );
      await mount(
        tester,
        Scaffold(
          body: PembinaHome(api: api, name: 'Guru'),
        ),
      );
      expect(find.text('Pramuka'), findsOneWidget);
      await tester.tap(find.text('Pramuka'));
      await tester.pumpAndSettle();
      expect(find.text('Tahun ajaran: 2026/2027'), findsOneWidget);
      await tester.tap(find.byTooltip('Tahun ajaran ekskul'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('2025/2026').last);
      await tester.pumpAndSettle();
      expect(find.text('Tahun ajaran: 2025/2026'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );
  testWidgets(
    'new BK handling submits and returns without a role picker or blocked pop',
    (tester) async {
      Map? body;
      final api = await apiFor('GURU_BK', (req) async {
        if (req.method == 'POST') {
          body = jsonDecode(req.body) as Map;
          return json({'id': 42, 'sumber': 'PENANGANAN'});
        }
        return json([
          {'id': 7, 'nama': 'Ani', 'nisn': '1234567890'},
        ]);
      });
      Map<String, dynamic>? result;
      await mount(
        tester,
        Builder(
          builder: (context) => Scaffold(
            body: FilledButton(
              onPressed: () async {
                result = await Navigator.of(context).push<Map<String, dynamic>>(
                  MaterialPageRoute(
                    builder: (_) =>
                        OpenHandlingScreen(api: KasusApi(api, role: 'GURU_BK')),
                  ),
                );
              },
              child: const Text('Mulai'),
            ),
          ),
        ),
      );
      await tester.tap(find.text('Mulai'));
      await tester.pumpAndSettle();
      await tester.tap(find.byType(DropdownButtonFormField<int>));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Ani · 1234567890').last);
      await tester.pumpAndSettle();
      await tester.enterText(
        find.byType(TextField).last,
        'Kebutuhan pendampingan siswa',
      );
      await tester.ensureVisible(
        find.widgetWithText(FilledButton, 'Buka penanganan'),
      );
      await tester.tap(find.widgetWithText(FilledButton, 'Buka penanganan'));
      await tester.pumpAndSettle();
      expect(body?['id_siswa'], 7);
      expect(result?['id'], 42);
      expect(find.text('Mulai'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );
  testWidgets(
    'parent badge keeps the selected child through tab and home card navigation',
    (tester) async {
      final requestedChildren = <String>[];
      final api = await apiFor('ORANG_TUA', (req) async {
        final path = req.url.path;
        final childId = req.url.queryParameters['child_id'] ?? '1';
        if (path.endsWith('/parent/dashboard')) {
          return json({
            'children': [
              {'id': 1, 'name': 'Naufal'},
              {'id': 2, 'name': 'Alya'},
            ],
            'child': {
              'id': int.parse(childId),
              'name': childId == '2' ? 'Alya' : 'Naufal',
            },
            'points_summary': {
              'earned_badges': childId == '2' ? 13 : 14,
              'total_badges': 24,
            },
          });
        }
        if (path.endsWith('/parent/achievements') ||
            path.endsWith('/parent/badges')) {
          requestedChildren.add(childId);
          return json({
            'child': {
              'id': int.parse(childId),
              'name': childId == '2' ? 'Alya' : 'Naufal',
            },
            'summary': {'earned': childId == '2' ? 13 : 14, 'total': 24},
            'items': [],
          });
        }
        return json({'groups': [], 'unread_count': 0});
      });
      await mount(
        tester,
        AccountHomeScreen(
          api: api,
          profile: const AccountProfile('Orang Tua', 'uji', [
            'ORANG_TUA',
          ], primaryRole: 'ORANG_TUA'),
          onLogout: () async {},
        ),
      );
      await tester.tap(find.widgetWithText(ChoiceChip, 'Alya'));
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(NavigationDestination, 'Prestasi'));
      await tester.pumpAndSettle();
      expect(requestedChildren.take(2), ['2', '2']);
      expect(find.text('Alya'), findsWidgets);
      await tester.tap(find.text('Badge Karakter'));
      await tester.pumpAndSettle();
      expect(find.text('13 dari 24 Badge Terbuka'), findsOneWidget);

      await tester.tap(find.widgetWithText(NavigationDestination, 'Beranda'));
      await tester.pumpAndSettle();
      await tester.scrollUntilVisible(
        find.text('Bintang Kedisiplinan & Prestasi'),
        300,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.tap(find.text('Bintang Kedisiplinan & Prestasi'));
      await tester.pumpAndSettle();
      expect(requestedChildren.skip(2).take(2), ['2', '2']);
      expect(find.text('Alya'), findsWidgets);
      expect(tester.takeException(), isNull);
    },
  );
}
