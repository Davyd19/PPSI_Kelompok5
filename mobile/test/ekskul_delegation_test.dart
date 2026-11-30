import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile/network/auth_api.dart';
import 'package:mobile/screens/ekskul_delegation_screen.dart';
import 'package:mobile/screens/ekskul_attendance_screen.dart';
import 'package:mobile/theme.dart';
import 'support/ui_test_fonts.dart';

class _Memory implements SessionStorage {
  String? value;
  @override
  Future<String?> read() async => value;
  @override
  Future<void> write(String text) async {
    value = text;
  }
}

http.Response json(Object data, [int status = 200]) => http.Response(
  jsonEncode(
    status < 400
        ? {'data': data}
        : {
            'error': {
              'code': 'DELEGATION_REQUIRED',
              'message': 'Tugas sudah dicabut.',
            },
          },
  ),
  status,
  headers: {'content-type': 'application/json; charset=utf-8'},
);
Future<AuthApi> apiFor(
  Future<http.Response> Function(http.Request) handler,
) async {
  final api = AuthApi(
    storage: _Memory(),
    client: MockClient((request) async {
      if (request.url.path.endsWith('/auth/login')) {
        return json({
          'access_token': 'test-access',
          'refresh_token': 'test-refresh',
          'user': {
            'name': 'Anggota Siswa',
            'identitas_login': 'anggota.siswa',
            'primary_role': 'SISWA',
            'available_roles': ['SISWA'],
          },
        });
      }
      return handler(request);
    }),
  );
  await api.login('anggota.siswa', 'input-sandi-uji');
  return api;
}

Future<void> open(WidgetTester tester, Widget screen) async {
  tester.view.devicePixelRatio = 1;
  tester.view.physicalSize = const Size(390, 844);
  addTearDown(tester.view.resetDevicePixelRatio);
  addTearDown(tester.view.resetPhysicalSize);
  await tester.pumpWidget(MaterialApp(theme: appTheme, home: screen));
  await tester.pumpAndSettle();
}

Future<void> tapText(WidgetTester tester, String text) async {
  final finder = find.text(text).last;
  await tester.ensureVisible(finder);
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

void main() {
  setUpAll(loadUiTestFonts);
  testWidgets(
    'empty tasks preserve the student workspace without a role picker',
    (tester) async {
      final api = await apiFor(
        (_) async => json({'pertemuan': [], 'pendaftaran': []}),
      );
      await open(tester, StudentEkskulTasksScreen(api: api));
      expect(
        find.textContaining('Belum ada tugas ekskul aktif'),
        findsOneWidget,
      );
      expect(find.text('Pilih peran'), findsNothing);
      expect(tester.takeException(), isNull);
    },
  );
  testWidgets(
    'student task opens a meeting and records attendance through the shared form',
    (tester) async {
      var state = 'BELUM_DIBUKA';
      Map<String, dynamic>? saved;
      final api = await apiFor((r) async {
        if (r.url.path.endsWith('/ekskul-tugas')) {
          return json({
            'pertemuan': [
              {
                'id': 11,
                'tanggal': '2026-11-30',
                'agenda': 'Latihan',
                'ekskul': {'nama': 'Pramuka'},
              },
            ],
            'pendaftaran': [],
          });
        }
        if (r.url.path.endsWith('/buka')) {
          state = 'DIBUKA';
          return json({});
        }
        if (r.method == 'PUT') {
          saved = jsonDecode(r.body) as Map<String, dynamic>;
          return json({'dicatat': 1});
        }
        return json({
          'pertemuan': {
            'id': 11,
            'tanggal': '2026-11-30',
            'jam_mulai': '14:00',
            'jam_selesai': '15:00',
            'lokasi': 'Lapangan',
            'agenda': 'Latihan',
            'status_pertemuan': 'TERJADWAL',
            'status_presensi': state,
          },
          'anggota': [
            {
              'id_keanggotaan': 7,
              'id_siswa': 3,
              'nama': 'Anggota Siswa',
              'status_kehadiran': null,
            },
          ],
        });
      });
      await open(tester, StudentEkskulTasksScreen(api: api));
      await tapText(tester, 'Pramuka');
      await tapText(tester, 'Buka Presensi');
      await tapText(tester, 'Catat Presensi');
      await tapText(tester, 'HADIR');
      await tapText(tester, 'Simpan Presensi (1)');
      await tester.enterText(
        find.byType(TextField).last,
        'Pencatatan manual kegiatan',
      );
      await tapText(tester, 'Simpan');
      expect(saved?['presensi'], [
        {
          'id_keanggotaan': 7,
          'status_kehadiran': 'HADIR',
          'keterangan': 'Pencatatan manual kegiatan',
        },
      ]);
      expect(tester.takeException(), isNull);
    },
  );
  testWidgets('closed student session has no enabled attendance controls', (
    tester,
  ) async {
    final api = await apiFor(
      (_) async => json({
        'pertemuan': {'status_presensi': 'DITUTUP'},
        'anggota': [
          {
            'id_keanggotaan': 7,
            'nama': 'Anggota Siswa',
            'status_kehadiran': 'HADIR',
          },
        ],
      }),
    );
    await open(
      tester,
      EkskulAttendanceScreen(api: api, meetingId: '11', delegated: true),
    );
    for (final chip in tester.widgetList<ChoiceChip>(find.byType(ChoiceChip))) {
      expect(chip.onSelected, isNull);
    }
    final button = tester.widget<FilledButton>(
      find.widgetWithText(FilledButton, 'Simpan Presensi (0)'),
    );
    expect(button.onPressed, isNull);
  });
  testWidgets('revoked task exposes an error instead of management buttons', (
    tester,
  ) async {
    final api = await apiFor((_) async => json({}, 403));
    await open(
      tester,
      EkskulAttendanceScreen(api: api, meetingId: '11', delegated: true),
    );
    expect(find.text('Tugas sudah dicabut.'), findsOneWidget);
    expect(find.byType(ChoiceChip), findsNothing);
  });
  testWidgets(
    'reviewer submits a recommendation without invoking the teacher decision endpoint',
    (tester) async {
      Map<String, dynamic>? sent;
      var reviews = <Map<String, dynamic>>[];
      final api = await apiFor((r) async {
        if (r.url.path.endsWith('/ekskul-tugas')) {
          return json({
            'pertemuan': [],
            'pendaftaran': [
              {
                'id_penugasan': 2,
                'ekskul': {
                  'id': 1,
                  'nama': 'Pramuka',
                  'tahun_ajaran': '2026/2027',
                },
              },
            ],
          });
        }
        if (r.url.path.endsWith('/tinjauan')) {
          sent = jsonDecode(r.body) as Map<String, dynamic>;
          reviews = [
            {
              'pemeriksa': 'Anggota Siswa',
              'rekomendasi': sent!['rekomendasi'],
              'catatan': sent!['catatan'],
              'waktu': '2026-11-30',
            },
          ];
          return json({}, 201);
        }
        expect(r.url.path.endsWith('/keputusan'), isFalse);
        return json([
          {
            'id': 5,
            'siswa': {'nama': 'Pendaftar Baru', 'nisn': '0012345678'},
            'status_keputusan': 'MENUNGGU',
            'tinjauan': reviews,
          },
        ]);
      });
      await open(tester, StudentEkskulTasksScreen(api: api));
      await tapText(tester, 'Pramuka');
      await tapText(tester, 'Beri Rekomendasi');
      await tester.enterText(
        find.byType(TextFormField),
        'Persyaratan sudah diperiksa',
      );
      await tapText(tester, 'Simpan Rekomendasi');
      expect(sent, {
        'rekomendasi': 'TERIMA',
        'catatan': 'Persyaratan sudah diperiksa',
      });
      expect(find.textContaining('MENUNGGU'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );
  testWidgets('teacher task editor selects members without a role switch', (
    tester,
  ) async {
    Map<String, dynamic>? sent;
    final api = await apiFor((r) async {
      if (r.url.path.endsWith('/anggota')) {
        return json([
          {
            'id': 7,
            'nama': 'Anggota Siswa',
            'aktif': true,
            'tanggal_mulai': '2026-07-01',
          },
        ]);
      }
      if (r.method == 'POST') {
        sent = jsonDecode(r.body) as Map<String, dynamic>;
        return json({}, 201);
      }
      return json([]);
    });
    await open(
      tester,
      EkskulDelegationScreen(api: api, periodId: '1', meetingId: '11'),
    );
    await tester.tap(find.byType(DropdownButtonFormField<String>));
    await tester.pumpAndSettle();
    await tapText(tester, 'Anggota Siswa');
    await tapText(tester, 'Tugaskan Anggota');
    await tapText(tester, 'Lanjutkan');
    expect(sent, {'id_keanggotaan': 7});
    expect(tester.takeException(), isNull);
  });
}
