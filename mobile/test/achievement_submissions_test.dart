import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile/network/auth_api.dart';
import 'package:mobile/screens/student/achievement_submissions_screen.dart';
import 'package:mobile/theme.dart';

class Storage implements SessionStorage {
  @override
  Future<String?> read() async => null;
  @override
  Future<void> write(String value) async {}
}

http.Response json(Object data) => http.Response(
  jsonEncode({'data': data}),
  200,
  headers: {'Content-Type': 'application/json; charset=utf-8'},
);
Future<AuthApi> api(http.Response Function(http.Request) handle) async {
  final result = AuthApi(
    storage: Storage(),
    baseUrl: 'https://dummy.invalid',
    client: MockClient((request) async {
      if (request.url.path == '/auth/login') {
        return json({
          'access_token': 'dummy-access',
          'refresh_token': 'dummy-refresh',
          'user': {
            'name': 'Dummy',
            'identitas_login': 'dummy',
            'available_roles': ['SISWA'],
          },
        });
      }
      return handle(request);
    }),
  );
  await result.login('dummy', 'dummy-password');
  return result;
}

void main() {
  testWidgets(
    'pending submission shows review status and never claims official verification',
    (tester) async {
      final client = await api(
        (request) => http.Response(
          jsonEncode({
            'data': [
              {
                'id': 7,
                'judul': 'Lomba Dummy',
                'tanggal': '2026-12-01',
                'tingkat_prestasi': 'SEKOLAH',
                'hasil_prestasi': 'Juara 2',
                'status': 'MENUNGGU',
              },
            ],
            'meta': {'total': 1},
          }),
          200,
          headers: {'Content-Type': 'application/json; charset=utf-8'},
        ),
      );
      await tester.pumpWidget(
        MaterialApp(
          theme: appTheme,
          home: AchievementSubmissionsScreen(api: client),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Lomba Dummy'), findsOneWidget);
      expect(find.text('Menunggu pemeriksaan'), findsWidgets);
      expect(
        find.textContaining('belum menjadi prestasi resmi'),
        findsOneWidget,
      );
      expect(find.text('Terverifikasi'), findsNothing);
      await tester.pumpWidget(const SizedBox());
      client.close();
    },
  );
  testWidgets(
    'mandatory image blocks submission; draft failure preserves typed data',
    (tester) async {
      var writes = 0;
      final client = await api((request) {
        writes++;
        return http.Response(
          '{"error":{"message":"Gangguan dummy, coba lagi."}}',
          503,
          headers: {'Content-Type': 'application/json; charset=utf-8'},
        );
      });
      await tester.pumpWidget(
        MaterialApp(
          theme: appTheme,
          home: AchievementSubmissionEditor(api: client),
        ),
      );
      await tester.enterText(
        find.widgetWithText(TextFormField, 'Nama kompetisi/penghargaan *'),
        'Judul yang dipertahankan',
      );
      await tester.enterText(
        find.widgetWithText(TextFormField, 'Hasil prestasi *'),
        'Juara 2',
      );
      final send = find.widgetWithText(FilledButton, 'Kirim pengajuan');
      final scroll = find.byType(Scrollable).last;
      await tester.scrollUntilVisible(send, 300, scrollable: scroll);
      await tester.tap(send);
      await tester.pumpAndSettle();
      await tester.scrollUntilVisible(
        find.text('Pilih satu foto JPEG/PNG sebagai bukti.'),
        -300,
        scrollable: scroll,
      );
      expect(
        find.text('Pilih satu foto JPEG/PNG sebagai bukti.'),
        findsOneWidget,
      );
      expect(writes, 0);
      final draft = find.widgetWithText(OutlinedButton, 'Simpan draf');
      await tester.scrollUntilVisible(draft, 300, scrollable: scroll);
      await tester.tap(draft);
      await tester.pumpAndSettle();
      await tester.scrollUntilVisible(
        find.text('Gangguan dummy, coba lagi.'),
        -300,
        scrollable: scroll,
      );
      expect(writes, 1);
      expect(find.text('Gangguan dummy, coba lagi.'), findsOneWidget);
      expect(find.text('Judul yang dipertahankan'), findsOneWidget);
      await tester.pumpWidget(const SizedBox());
      client.close();
    },
  );
}
