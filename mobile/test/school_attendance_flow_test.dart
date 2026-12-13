import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:mobile_scanner/mobile_scanner.dart';
import 'package:mobile/screens/account_home_screen.dart';
import 'package:mobile/network/auth_api.dart';
import 'package:mobile/screens/student/attendance_history_screen.dart';
import 'package:mobile/screens/parent/parent_attendance_screen.dart';
import 'package:mobile/widgets/zuhur_declaration.dart';
import 'navigation_notifications_test.dart' as support;
import 'support/ui_test_fonts.dart';

class _Camera extends MobileScannerPlatform {
  final stream = StreamController<BarcodeCapture?>.broadcast();
  @override
  Stream<BarcodeCapture?> get barcodesStream => stream.stream;
  @override
  Stream<TorchState> get torchStateStream => const Stream.empty();
  @override
  Stream<double> get zoomScaleStateStream => const Stream.empty();
  @override
  Widget buildCameraView() => const SizedBox.expand();
  @override
  Future<MobileScannerViewAttributes> start(StartOptions options) async =>
      const MobileScannerViewAttributes(
        cameraDirection: CameraFacing.back,
        currentTorchMode: TorchState.off,
        size: Size(640, 480),
        numberOfCameras: 1,
      );
  @override
  Future<void> stop() async {}
  @override
  Future<void> pause() async {}
  @override
  Future<void> updateScanWindow(Rect? window) async {}
  @override
  Future<void> dispose() async {}
  @override
  Future<void> toggleTorch() async {}
}

Map<String, dynamic> history(int child) => {
  'child': {'id': child, 'name': child == 1 ? 'Ani' : 'Budi'},
  'student': {'id': child, 'name': 'Siswa'},
  'children': [
    {'id': 1, 'name': 'Ani'},
    {'id': 2, 'name': 'Budi'},
  ],
  'month_name': 'Bulan Pengujian',
  'stats': {'hadir': 1, 'berhalangan': 1, 'alfa': 0, 'rate_percentage': 100},
  'calendar_records': [
    {
      'id_sesi': 1,
      'day': DateTime.now().day,
      'jenis_sesi': 'PAGI',
      'jenis_label': 'Presensi Masuk',
      'status': 'HADIR',
      'check_in_time': '07:00 WIB',
    },
    {
      'id_sesi': 2,
      'day': DateTime.now().day,
      'jenis_sesi': 'ZUHUR',
      'jenis_label': 'Salat Zuhur',
      'status': child == 1 ? 'PENGECUALIAN_SAH' : 'TIDAK_SALAT',
      'check_in_time': null,
    },
  ],
};
void main() {
  setUpAll(loadUiTestFonts);
  testWidgets('history shows both sessions without checkout or speed claims', (
    tester,
  ) async {
    final api = await support.apiFor(
      'SISWA',
      (req) async =>
          support.json(req.url.path.endsWith('/zuhur') ? {} : history(1)),
    );
    await support.mount(tester, AttendanceHistoryScreen(api: api));
    await tester.scrollUntilVisible(
      find.text('Presensi Masuk'),
      150,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.pumpAndSettle();
    expect(find.text('Presensi Masuk'), findsOneWidget);
    expect(find.text('Salat Zuhur'), findsWidgets);
    expect(find.text('Pulang'), findsNothing);
    expect(find.text('Laju'), findsNothing);
    expect(find.text('Hadir Tepat Waktu'), findsNothing);
    await tester.scrollUntilVisible(
      find.text('Berhalangan'),
      100,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.pumpAndSettle();
    expect(find.text('Berhalangan'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
  testWidgets(
    'parent switches child and keeps selected month and session filter',
    (tester) async {
      final sent = <http.Request>[];
      final api = await support.apiFor('ORANG_TUA', (req) async {
        sent.add(req);
        return support.json(
          history(
            int.tryParse(req.url.queryParameters['child_id'] ?? '1') ?? 1,
          ),
        );
      });
      await support.mount(tester, ParentAttendanceScreen(api: api));
      await tester.tap(find.byType(DropdownButtonFormField<int>));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Budi').last);
      await tester.pumpAndSettle();
      expect(sent.last.url.queryParameters['child_id'], '2');
      await tester.tap(find.text('Salat Zuhur').first);
      await tester.pumpAndSettle();
      expect(sent.last.url.queryParameters['jenis'], 'ZUHUR');
      await tester.tap(find.byTooltip('Bulan sebelumnya'));
      await tester.pumpAndSettle();
      expect(sent.last.url.queryParameters['child_id'], '2');
      expect(sent.last.url.queryParameters['jenis'], 'ZUHUR');
      expect(tester.takeException(), isNull);
    },
  );
  testWidgets('declaration requires confirmation and submits once', (
    tester,
  ) async {
    var writes = 0;
    var recorded = false;
    final api = await support.apiFor('SISWA', (req) async {
      if (req.method == 'POST') {
        writes++;
        expect(jsonDecode(req.body), {'konfirmasi': true});
        recorded = true;
        return support.json({});
      }
      return support.json({
        'eligible_student': true,
        'eligible': true,
        'can_declare': !recorded,
        'session_id': 9,
        'status': recorded ? 'PENGECUALIAN_SAH' : null,
      });
    });
    var opened = 0;
    await support.mount(
      tester,
      Scaffold(
        body: ZuhurDeclaration(api: api, onRecorded: () => opened++),
      ),
    );
    await tester.tap(find.text('Nyatakan Berhalangan'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Batal'));
    await tester.pumpAndSettle();
    expect(writes, 0);
    await tester.tap(find.text('Nyatakan Berhalangan'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Ya, berhalangan'));
    await tester.pumpAndSettle();
    expect(writes, 1);
    expect(opened, 1);
    final declareButton = tester.widget<OutlinedButton>(
      find.widgetWithText(OutlinedButton, 'Nyatakan Berhalangan'),
    );
    expect(declareButton.onPressed, isNull);
  });
  testWidgets(
    'temporary read failure retries but attendance writes are never repeated',
    (tester) async {
      var reads = 0, writes = 0;
      final api = await support.apiFor('SISWA', (req) async {
        if (req.method == 'POST') {
          writes++;
          return http.Response('{"error":{"message":"Gagal menyimpan"}}', 503);
        }
        reads++;
        return reads < 3
            ? http.Response('{"error":{"message":"Sementara"}}', 503)
            : support.json({'ok': true});
      });
      Map<String, dynamic>? result;
      final future = api.studentDashboard().then((v) => result = v);
      await tester.pump();
      await tester.pump(const Duration(seconds: 1));
      await tester.pump();
      await tester.pump(const Duration(seconds: 2));
      await tester.pump();
      await future;
      expect(reads, 3);
      expect(result?['ok'], true);
      await expectLater(
        api.studentScanAttendance(qrCode: 'QR-uji'),
        throwsA(isA<AuthError>()),
      );
      expect(writes, 1);
    },
  );
  testWidgets('student ekskul tab has a single header', (tester) async {
    final api = await support.apiFor('SISWA', (req) async {
      if (req.url.path.contains('/extracurriculars')) {
        return support.json({'summary': {}, 'categories': [], 'items': []});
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
    await tester.tap(find.widgetWithText(NavigationDestination, 'Ekskul'));
    await tester.pumpAndSettle();
    expect(find.byType(AppBar), findsOneWidget);
    expect(find.text('Ekstrakurikuler'), findsOneWidget);
  });
  testWidgets(
    'scan success dialog leads to actual history tab and has no manual input',
    (tester) async {
      final old = MobileScannerPlatform.instance, cam = _Camera();
      MobileScannerPlatform.instance = cam;
      addTearDown(() async {
        MobileScannerPlatform.instance = old;
        await cam.stream.close();
      });
      final api = await support.apiFor('SISWA', (req) async {
        if (req.url.path.endsWith('/attendance/scan')) {
          return support.json({
            'jenis_sesi': 'ZUHUR',
            'check_in_time': '12:10 WIB',
          });
        }
        if (req.url.path.endsWith('/attendance/history')) {
          return support.json(history(1));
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
      final scan = find.textContaining('Pindai');
      if (scan.evaluate().isEmpty) {
        await tester.tap(find.textContaining('Scan').first);
      } else {
        await tester.tap(scan.first);
      }
      await tester.pumpAndSettle();
      expect(find.byType(TextField), findsNothing);
      cam.stream.add(
        const BarcodeCapture(
          barcodes: [Barcode(rawValue: 'SIMK-PRESENSI:1:0:test')],
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Presensi berhasil'), findsOneWidget);
      await tester.tap(find.text('Lihat riwayat'));
      await tester.pumpAndSettle();
      expect(
        tester.widget<NavigationBar>(find.byType(NavigationBar)).selectedIndex,
        1,
      );
      expect(tester.takeException(), isNull);
    },
  );
}
