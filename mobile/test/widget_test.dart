import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile/main.dart';
import 'package:mobile/screens/teacher/teacher_home.dart';
import 'package:mobile/screens/teacher/profile_screen.dart';
import 'package:mobile/network/auth_api.dart';

class MemoryStorage implements SessionStorage {
  String? value;
  @override
  Future<String?> read() async => value;
  @override
  Future<void> write(String value) async => this.value = value;
}

final profile = {
  'name': 'Siswa Contoh',
  'identitas_login': 'contoh.siswa',
  'available_roles': ['SISWA'],
};
http.Response jsonResponse(Object data, [int status = 200]) => http.Response(
  jsonEncode(data),
  status,
  headers: {'Content-Type': 'application/json; charset=utf-8'},
);
Map<String, Object> tokens(String refresh) => {
  'access_token': 'access',
  'refresh_token': refresh,
  'user': profile,
};
Future<void> press(WidgetTester tester, String text) async {
  final button = find.widgetWithText(FilledButton, text);
  await tester.ensureVisible(button);
  await tester.tap(button);
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('login submits credentials to server and opens student badges', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(360, 780);
    addTearDown(tester.view.resetDevicePixelRatio);
    addTearDown(tester.view.resetPhysicalSize);
    final storage = MemoryStorage();
    final api = AuthApi(
      storage: storage,
      client: MockClient((request) async {
        if (request.url.path.endsWith('/auth/login')) {
          final body = jsonDecode(request.body) as Map;
          expect(body['identitas_akun'], 'contoh.siswa');
          expect(body['platform'], 'mobile');
          expect(body['kata_sandi'], 'Contoh123!');
          return jsonResponse({'data': tokens('session-refresh')});
        }
        if (request.url.path.endsWith('/student/dashboard')) {
          return jsonResponse({'data': <String, dynamic>{}});
        }
        if (request.url.path.endsWith('/student/notifications')) {
          return jsonResponse({
            'data': {'unread_count': 0, 'groups': [], 'filter_tabs': []},
          });
        }
        if (request.url.path.endsWith('/student/ekskul-tugas')) {
          return jsonResponse({
            'data': {'pertemuan': [], 'pendaftaran': []},
          });
        }
        expect(request.url.path, endsWith('/student/badges'));
        expect(request.headers['Authorization'], 'Bearer access');
        return jsonResponse({
          'data': [
            {
              'id': 1,
              'badge': 'Rajin',
              'nama': 'Perunggu',
              'progress': 3,
              'target': 5,
              'sementara': true,
              'diperoleh': false,
            },
          ],
        });
      }),
    );
    addTearDown(api.close);
    await tester.pumpWidget(KesiswaanApp(api: api));
    await tester.pumpAndSettle();
    await press(tester, 'Masuk ke SIM Kesiswaan');
    expect(find.text('Identitas akun wajib diisi'), findsOneWidget);
    final identity = find.byKey(const Key('identity'));
    final password = find.byKey(const Key('password'));
    await tester.ensureVisible(identity);
    await tester.enterText(identity, 'contoh.siswa');
    await tester.ensureVisible(password);
    await tester.enterText(password, 'Contoh123!');
    await press(tester, 'Masuk ke SIM Kesiswaan');
    expect(find.text('Beranda Siswa'), findsOneWidget);
    expect(storage.value, isNot(contains('Contoh123!')));
    await tester.ensureVisible(find.text('Koleksi Badge'));
    await tester.tap(find.text('Koleksi Badge'));
    await tester.pumpAndSettle();
    expect(find.text('Rajin · Perunggu'), findsOneWidget);
    expect(find.text('3 / 5 · Progres sementara'), findsOneWidget);
    await tester.tap(find.widgetWithText(ChoiceChip, 'Diperoleh'));
    await tester.pumpAndSettle();
    expect(find.text('Belum ada badge yang diperoleh.'), findsOneWidget);
    await tester.tap(find.widgetWithText(ChoiceChip, 'Dalam Progres'));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Rajin · Perunggu'));
    await tester.tap(find.text('Rajin · Perunggu'));
    await tester.pumpAndSettle();
    expect(find.text('Detail Badge'), findsOneWidget);
    expect(find.text('Progres: 3 / 5 · Progres sementara'), findsOneWidget);
    expect(tester.takeException(), isNull);
    await tester.pumpWidget(const SizedBox.shrink());
  });

  testWidgets(
    'teacher sees every assignment on one home without choosing a role at 390 dp with larger text',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(390, 820);
      tester.platformDispatcher.textScaleFactorTestValue = 1.5;
      addTearDown(tester.view.resetDevicePixelRatio);
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      final staff = {
        'name': 'Guru Pembina Contoh',
        'identitas_login': 'contoh.guru',
        'available_roles': ['GURU', 'PEMBINA_EKSTRAKURIKULER'],
      };
      final storage = MemoryStorage()
        ..value = jsonEncode({'refresh': 'old', 'logout': []});
      var loggedOut = false;
      final api = AuthApi(
        storage: storage,
        client: MockClient((request) async {
          if (request.url.path.endsWith('/refresh')) {
            return jsonResponse({
              'data': {...tokens('new'), 'user': staff},
            });
          }
          if (request.url.path.endsWith('/logout')) {
            loggedOut = true;
            return http.Response('', 204);
          }
          if (request.url.path.endsWith('/me')) {
            return jsonResponse({'data': staff});
          }
          if ((request.url.path.endsWith('/guru/profil') ||
              request.url.path.endsWith('/auth/profile'))) {
            return jsonResponse({
              'data': {
                'nama': staff['name'],
                'identitas_login': staff['identitas_login'],
                'status_akun': 'AKTIF',
                'email': 'guru@example.test',
                'telepon': '081234567890',
                'peran': ['Guru'],
                'wali_kelas': [],
                'pembina_ekstrakurikuler': ['Pramuka'],
              },
            });
          }
          return jsonResponse({
            'error': {'message': 'Data pengujian belum tersedia'},
          }, 503);
        }),
      );
      addTearDown(api.close);
      await tester.pumpWidget(KesiswaanApp(api: api));
      await tester.pumpAndSettle();
      expect(find.text('Pilih peran'), findsNothing);
      expect(find.text('Beranda Guru'), findsOneWidget);
      expect(find.byType(TeacherHome), findsOneWidget);
      expect(find.text('Ekskul Binaan'), findsOneWidget);
      expect(
        find.widgetWithText(NavigationDestination, 'Ekskul'),
        findsNothing,
      );
      await tester.tap(find.byTooltip('Buka profil'));
      await tester.pumpAndSettle();
      expect(find.byType(ProfileScreen), findsOneWidget);
      expect(find.text('Penugasan aktif'), findsNothing);
      expect(find.text('Ganti peran'), findsNothing);
      final logout = find.widgetWithText(OutlinedButton, 'Keluar');
      await tester.scrollUntilVisible(
        logout,
        300,
        scrollable: find.byType(Scrollable).last,
      );
      await tester.ensureVisible(logout);
      await tester.pumpAndSettle();
      await tester.tap(logout);
      await tester.pumpAndSettle();
      expect(find.text('Keluar dari akun?'), findsOneWidget);
      await press(tester, 'Ya, keluar');
      expect(loggedOut, isTrue);
      expect(find.text('Selamat Datang'), findsOneWidget);
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );

  test(
    'restore rotates token once, offline logout persists and retries after restart',
    () async {
      final storage = MemoryStorage()
        ..value = jsonEncode({'refresh': 'old', 'logout': []});
      var online = true;
      var refreshes = 0;
      final revoked = <String>[];
      MockClient transport() => MockClient((request) async {
        if (!online) throw http.ClientException('offline');
        if (request.url.path.endsWith('/refresh')) {
          refreshes++;
          return jsonResponse({'data': tokens('rotated')});
        }
        if (request.url.path.endsWith('/logout')) {
          revoked.add(
            (jsonDecode(request.body) as Map)['refresh_token'] as String,
          );
          return http.Response('', 204);
        }
        return jsonResponse({'data': profile});
      });
      final api = AuthApi(storage: storage, client: transport());
      expect((await api.restore())?.identity, 'contoh.siswa');
      expect(refreshes, 1);
      expect(storage.value, contains('rotated'));
      online = false;
      await api.logout();
      await api.retryPendingLogout();
      final saved = jsonDecode(storage.value!) as Map;
      expect(saved['refresh'], isNull);
      expect(saved['logout'], ['rotated']);
      api.close();
      online = true;
      final restarted = AuthApi(storage: storage, client: transport());
      expect(await restarted.restore(), isNull);
      await restarted.retryPendingLogout();
      expect(revoked, ['rotated']);
      expect((jsonDecode(storage.value!) as Map)['logout'], isEmpty);
      restarted.close();
    },
  );

  test(
    'connection failure keeps token while a rejected session clears it',
    () async {
      final storage = MemoryStorage()
        ..value = jsonEncode({'refresh': 'old', 'logout': []});
      var online = false;
      final api = AuthApi(
        storage: storage,
        client: MockClient((_) async {
          if (!online) throw http.ClientException('offline');
          return jsonResponse({
            'error': {'message': 'Sesi berakhir'},
          }, 401);
        }),
      );
      await expectLater(api.restore(), throwsA(isA<AuthError>()));
      expect(storage.value, contains('old'));
      online = true;
      expect(await api.restore(), isNull);
      expect((jsonDecode(storage.value!) as Map)['refresh'], isNull);
      api.close();
    },
  );

  test(
    'PATCH dikirim sebagai PATCH (buka/tutup pendaftaran Pembina)',
    () async {
      final methods = <String>[];
      final storage = MemoryStorage()
        ..value = jsonEncode({'refresh': 'old', 'logout': []});
      final api = AuthApi(
        storage: storage,
        client: MockClient((request) async {
          if (request.url.path.endsWith('/refresh')) {
            return jsonResponse({'data': tokens('rotated')});
          }
          if (request.url.path.endsWith('/me')) {
            return jsonResponse({'data': profile});
          }
          methods.add('${request.method} ${request.url.path}');
          return jsonResponse({
            'data': {'id': 7, 'status_pendaftaran': 'DITUTUP'},
          });
        }),
      );
      addTearDown(api.close);
      await api.restore();
      final saved = await api.pembinaSend(
        '/kegiatan/7',
        method: 'PATCH',
        body: {'status_pendaftaran': 'DITUTUP'},
      );
      expect(methods, ['PATCH /api/v1/pembina/kegiatan/7']);
      expect((saved as Map)['status_pendaftaran'], 'DITUTUP');
    },
  );

  test(
    'merged API preserves PUT, metadata, and binary upload after refresh',
    () async {
      final requests = <http.Request>[];
      var rotated = false;
      final storage = MemoryStorage()
        ..value = jsonEncode({'refresh': 'old', 'logout': []});
      final api = AuthApi(
        storage: storage,
        client: MockClient((request) async {
          if (request.url.path.endsWith('/refresh')) {
            rotated = true;
            return jsonResponse({'data': tokens('rotated')});
          }
          expect(rotated, true);
          expect(request.headers['Authorization'], 'Bearer access');
          if (request.url.path.endsWith('/me')) {
            return jsonResponse({'data': profile});
          }
          requests.add(request);
          if (request.url.path.endsWith('/list')) {
            return jsonResponse({
              'data': [],
              'meta': {'total': 7},
            });
          }
          return jsonResponse({
            'data': {'ok': true},
          });
        }),
      );
      addTearDown(api.close);
      await api.restore();
      await api.pembinaSend(
        '/jadwal/1',
        method: 'PUT',
        body: {'agenda': 'Latihan'},
      );
      final meta = await api.sendWithMeta('/list');
      await api.upload(
        '/guru/bukti',
        bytes: [1, 2, 3],
        contentType: 'image/png',
        filename: 'bukti.png',
      );
      expect(requests[0].method, 'PUT');
      expect(jsonDecode(requests[0].body), {'agenda': 'Latihan'});
      expect(meta['meta'], {'total': 7});
      expect(requests[1].method, 'GET');
      expect(requests[2].method, 'POST');
      expect(requests[2].bodyBytes, [1, 2, 3]);
      expect(requests[2].headers['X-Filename'], 'bukti.png');
    },
  );
}
