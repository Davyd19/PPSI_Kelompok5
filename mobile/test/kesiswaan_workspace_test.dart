import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile/network/auth_api.dart';
import 'package:mobile/screens/kesiswaan/kesiswaan_workspace.dart';
import 'package:mobile/screens/kesiswaan/report_form.dart';
import 'support/ui_test_fonts.dart';

class _Storage implements SessionStorage {
  @override
  Future<String?> read() async => null;
  @override
  Future<void> write(String value) async {}
}

http.Response _ok(Object value) => http.Response(
  jsonEncode({'data': value}),
  200,
  headers: {'content-type': 'application/json; charset=utf-8'},
);

Future<void> _capture(WidgetTester tester, GlobalKey key, String name) async {
  final directory = Platform.environment['PPSI_UI_CAPTURE_DIR'];
  if (directory == null) return;
  await tester.runAsync(() async {
    final boundary =
        key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
    final image = await boundary.toImage();
    final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
    await Directory(directory).create(recursive: true);
    await File(
      '$directory/$name.png',
    ).writeAsBytes(bytes!.buffer.asUint8List());
    image.dispose();
  });
}

void main() {
  setUpAll(loadUiTestFonts);
  testWidgets(
    'Kesiswaan mobile handles a follow-up proposal without attendance',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(360, 800));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      String? decision;
      final api = AuthApi(
        baseUrl: 'https://dummy.invalid',
        storage: _Storage(),
        client: MockClient((request) async {
          if (request.url.path == '/auth/login') {
            return _ok({
              'access_token': 'test',
              'refresh_token': 'refresh',
              'user': {
                'name': 'Petugas',
                'identitas_login': 'petugas',
                'available_roles': ['KESISWAAN'],
                'primary_role': 'KESISWAAN',
              },
            });
          }
          if (request.url.path == '/kesiswaan-mobile/reports') {
            return _ok([]);
          }
          if (request.url.path == '/kesiswaan-mobile/clubs') {
            return _ok([]);
          }
          if (request.url.path == '/kesiswaan-mobile/achievement-submissions') {
            return _ok([]);
          }
          if (request.url.path == '/kesiswaan-mobile/achievements') {
            return _ok([]);
          }
          if (request.url.path == '/kesiswaan-mobile/dashboard') {
            return _ok({'reports': [], 'active_cases': 0});
          }
          if (request.url.path == '/kesiswaan-mobile/proposals' &&
              request.method == 'GET') {
            return _ok([
              {
                'id': 12,
                'jenis': 'USULAN_RUJUKAN',
                'status_usulan': 'MENUNGGU',
                'ringkasan_diizinkan': 'Perlu pertemuan',
                'laporan_pelanggaran': {
                  'siswa': {'nama': 'Siswa A'},
                },
              },
            ]);
          }
          if (request.url.path == '/kesiswaan-mobile/proposals/12/decision') {
            decision = jsonDecode(request.body)['keputusan'] as String;
            return _ok({'status_usulan': 'DISETUJUI'});
          }
          return http.Response('Not found', 404);
        }),
      );
      addTearDown(api.close);
      await api.login('petugas', 'sandi');
      await tester.pumpWidget(
        MaterialApp(
          home: KesiswaanWorkspace(
            api: api,
            profile: const AccountProfile('Petugas', 'petugas', [
              'KESISWAAN',
            ], primaryRole: 'KESISWAAN'),
            onLogout: () async {},
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Presensi'), findsNothing);
      expect(find.text('Beranda Kesiswaan'), findsOneWidget);
      expect(find.byType(NavigationBar), findsOneWidget);
      await tester.tap(find.text('Ekskul').last);
      await tester.pumpAndSettle();
      expect(find.text('Ekskul Binaan'), findsOneWidget);
      await tester.tap(find.text('Beranda').last);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Laporan').last);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Usulan tindak lanjut'));
      await tester.pumpAndSettle();
      expect(find.textContaining('Siswa A'), findsOneWidget);
      await tester.tap(find.textContaining('Siswa A'));
      await tester.pumpAndSettle();
      await tester.enterText(
        find.widgetWithText(TextField, 'Alasan keputusan *'),
        'Disetujui',
      );
      await tester.enterText(
        find.widgetWithText(TextField, 'Arahan tindak lanjut *'),
        'Hubungi wali',
      );
      await tester.tap(find.text('Setujui'));
      await tester.pumpAndSettle();
      expect(decision, 'SETUJUI');
    },
  );

  testWidgets('Kesiswaan report shows required-field errors before sending', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(390, 800));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    var sent = 0;
    final api = AuthApi(
      baseUrl: 'https://dummy.invalid',
      storage: _Storage(),
      client: MockClient((request) async {
        if (request.url.path == '/auth/login') {
          return _ok({
            'access_token': 'test',
            'refresh_token': 'refresh',
            'user': {
              'name': 'Petugas',
              'identitas_login': 'petugas',
              'available_roles': ['KESISWAAN'],
              'primary_role': 'KESISWAAN',
            },
          });
        }
        if (request.url.path == '/kesiswaan-mobile/lookups') {
          return _ok({'students': [], 'categories': []});
        }
        if (request.method == 'POST') sent++;
        return http.Response('Not found', 404);
      }),
    );
    addTearDown(api.close);
    await api.login('petugas', 'sandi');
    await tester.pumpWidget(MaterialApp(home: KesiswaanReportForm(api: api)));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Simpan laporan'));
    await tester.pumpAndSettle();
    expect(find.text('Pilih siswa yang dilaporkan.'), findsOneWidget);
    expect(find.text('Pilih kategori pelanggaran.'), findsOneWidget);
    expect(find.text('Isi uraian kejadian.'), findsOneWidget);
    expect(sent, 0);
  });

  testWidgets(
    'Embedded Kesiswaan uses teacher navigation without a second bar',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(390, 800));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      final api = AuthApi(
        baseUrl: 'https://dummy.invalid',
        storage: _Storage(),
        client: MockClient((request) async {
          if (request.url.path == '/auth/login') {
            return _ok({
              'access_token': 'test',
              'refresh_token': 'refresh',
              'user': {
                'name': 'Petugas',
                'identitas_login': 'petugas',
                'available_roles': ['GURU', 'KESISWAAN'],
                'primary_role': 'GURU',
              },
            });
          }
          if (request.url.path == '/kesiswaan-mobile/dashboard') {
            return _ok({'reports': [], 'active_cases': 0});
          }
          return _ok([]);
        }),
      );
      addTearDown(api.close);
      await api.login('petugas', 'sandi');
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: KesiswaanWorkspace(
              api: api,
              embedded: true,
              profile: const AccountProfile('Petugas', 'petugas', [
                'GURU',
                'KESISWAAN',
              ], primaryRole: 'GURU'),
              onLogout: () async {},
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.byType(NavigationBar), findsNothing);
      expect(find.text('Menu Kesiswaan'), findsOneWidget);
      await tester.tap(find.text('Ekskul Binaan'));
      await tester.pumpAndSettle();
      expect(find.text('Ekskul Binaan'), findsOneWidget);
      expect(find.byType(NavigationBar), findsNothing);
      await tester.tap(find.byType(BackButton));
      await tester.pumpAndSettle();
      expect(find.text('Menu Kesiswaan'), findsOneWidget);
    },
  );

  testWidgets(
    'Kesiswaan home previews real data and keeps four views legible',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(360, 800));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      final api = AuthApi(
        baseUrl: 'https://dummy.invalid',
        storage: _Storage(),
        client: MockClient((request) async {
          switch (request.url.path) {
            case '/auth/login':
              return _ok({
                'access_token': 'test',
                'refresh_token': 'refresh',
                'user': {
                  'name': 'Petugas',
                  'identitas_login': 'petugas',
                  'available_roles': ['KESISWAAN'],
                  'primary_role': 'KESISWAAN',
                },
              });
            case '/kesiswaan-mobile/dashboard':
              return _ok({
                'reports': [
                  {'status_verifikasi': 'MENUNGGU', 'total': 2},
                ],
                'active_cases': 3,
                'queue': [
                  {
                    'id': 5,
                    'siswa': 'Siswa Laporan',
                    'kategori': 'Terlambat',
                    'status_verifikasi': 'MENUNGGU',
                  },
                ],
              });
            case '/kesiswaan-mobile/proposals':
              return _ok([
                {
                  'id': 7,
                  'jenis': 'USULAN_RUJUKAN',
                  'status_usulan': 'MENUNGGU',
                  'ringkasan_diizinkan': 'Pertemuan wali',
                  'penanganan_siswa': {
                    'siswa': {'nama': 'Siswa Usulan'},
                  },
                },
              ]);
            case '/kesiswaan-mobile/achievement-submissions':
              return _ok([
                {
                  'id': 9,
                  'judul': 'Juara lomba',
                  'status': 'MENUNGGU',
                  'siswa': {'nama': 'Siswa Prestasi'},
                },
              ]);
            case '/kesiswaan-mobile/clubs':
              return _ok([
                {
                  'id': 3,
                  'nama': 'Pramuka',
                  'tahun_ajaran': '2026/2027',
                  'jumlah_anggota': 24,
                },
              ]);
            case '/kesiswaan-mobile/reports':
            case '/kesiswaan-mobile/achievements':
              return _ok([]);
            default:
              return http.Response('Not found', 404);
          }
        }),
      );
      addTearDown(api.close);
      await api.login('petugas', 'sandi');
      final captureKey = GlobalKey();
      for (final width in [360.0, 390.0]) {
        await tester.binding.setSurfaceSize(Size(width, 800));
        await tester.pumpWidget(
          MaterialApp(
            home: RepaintBoundary(
              key: captureKey,
              child: MediaQuery(
                data: const MediaQueryData(textScaler: TextScaler.linear(1.3)),
                child: KesiswaanWorkspace(
                  key: ValueKey(width),
                  api: api,
                  profile: const AccountProfile('Petugas', 'petugas', [
                    'KESISWAAN',
                  ], primaryRole: 'KESISWAAN'),
                  onLogout: () async {},
                ),
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();
        expect(find.text('Siswa Laporan · Terlambat'), findsOneWidget);
        expect(find.text('2'), findsWidgets);
        expect(find.text('3'), findsWidgets);
        expect(tester.takeException(), isNull);
        await _capture(tester, captureKey, 'kesiswaan-home-${width.toInt()}');
        await tester.scrollUntilVisible(
          find.textContaining('Siswa Usulan'),
          250,
          scrollable: find.byType(Scrollable).first,
        );
        await tester.pumpAndSettle();
        expect(find.textContaining('Siswa Usulan'), findsOneWidget);
        await _capture(
          tester,
          captureKey,
          'kesiswaan-home-preview-${width.toInt()}',
        );
        await tester.tap(find.text('Laporan').last);
        await tester.pumpAndSettle();
        expect(find.text('Pelanggaran siswa'), findsOneWidget);
        expect(tester.takeException(), isNull);
        await _capture(
          tester,
          captureKey,
          'kesiswaan-reports-${width.toInt()}',
        );
        await tester.tap(find.text('Prestasi').last);
        await tester.pumpAndSettle();
        expect(find.text('Prestasi siswa'), findsOneWidget);
        expect(tester.takeException(), isNull);
        await _capture(
          tester,
          captureKey,
          'kesiswaan-achievements-${width.toInt()}',
        );
        await tester.tap(find.text('Ekskul').last);
        await tester.pumpAndSettle();
        expect(find.text('Ekskul yang dibina'), findsOneWidget);
        expect(find.text('Pramuka'), findsOneWidget);
        expect(tester.takeException(), isNull);
        await _capture(tester, captureKey, 'kesiswaan-clubs-${width.toInt()}');
        await tester.tap(find.text('Beranda').last);
        await tester.pumpAndSettle();
      }
    },
  );
}
