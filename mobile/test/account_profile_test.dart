import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:mobile/screens/profile/account_profile_editor.dart';
import 'package:mobile/widgets/attendance_activity.dart';
import 'package:mobile/network/school_attendance_api.dart';
import 'navigation_notifications_test.dart' show apiFor, json, mount;
import 'support/ui_test_fonts.dart';

void main() {
  setUpAll(loadUiTestFonts);
  for (final width in [360.0, 390.0]) {
    testWidgets(
      'shared profile contact and password at $width with large text and keyboard',
      (tester) async {
        var data = <String, dynamic>{
          'name': 'Alya Ramadhani',
          'identitas_login': 'alya.ramadhani',
          'primary_role': 'SISWA',
          'nisn': '9900000002',
          'jenis_kelamin': 'P',
          'agama': 'ISLAM',
          'email': 'alya@uji.invalid',
          'telepon': '081234567890',
        };
        final methods = <String>[];
        var passwordCalls = 0, fail = true;
        final api = await apiFor('SISWA', (r) async {
          methods.add('${r.method} ${r.url.path}');
          if (r.url.path.endsWith('/auth/profile')) {
            if (r.method == 'PATCH') {
              final body = jsonDecode(r.body) as Map;
              expect(body.keys.toSet(), {'email', 'telepon'});
              if (fail) {
                return http.Response(
                  jsonEncode({
                    'error': {'message': 'Format kontak salah'},
                  }),
                  422,
                  headers: {'content-type': 'application/json'},
                );
              }
              data = {...data, ...Map<String, dynamic>.from(body)};
            }
            return json(data);
          }
          if (r.url.path.endsWith('/auth/password')) {
            passwordCalls++;
            final body = jsonDecode(r.body) as Map;
            expect(body['konfirmasi_kata_sandi'], body['kata_sandi_baru']);
            return json({
              'access_token': 'new-access',
              'refresh_token': 'new-refresh',
            });
          }
          return json({});
        });
        addTearDown(api.close);
        await mount(
          tester,
          Scaffold(
            body: AccountProfileEditor(api: api, onLogout: () {}),
          ),
        );
        tester.view.physicalSize = Size(width, 780);
        tester.platformDispatcher.textScaleFactorTestValue = 1.4;
        addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
        await tester.pumpAndSettle();
        expect(find.text('Perempuan'), findsOneWidget);
        expect(find.text('ISLAM'), findsOneWidget);
        final contact = find.text('Ubah kontak');
        await tester.ensureVisible(contact);
        await tester.tap(contact);
        await tester.pumpAndSettle();
        await tester.enterText(
          find.byType(TextField).first,
          'baru@uji.invalid',
        );
        await tester.enterText(find.byType(TextField).last, '081234567899');
        tester.view.viewInsets = const FakeViewPadding(bottom: 280);
        await tester.pumpAndSettle();
        await tester.ensureVisible(find.text('Simpan'));
        await tester.tap(find.text('Simpan'));
        await tester.pumpAndSettle();
        expect(find.text('Format kontak salah'), findsOneWidget);
        expect(find.text('baru@uji.invalid'), findsOneWidget);
        fail = false;
        await tester.tap(find.text('Simpan'));
        tester.view.viewInsets = const FakeViewPadding();
        await tester.pumpAndSettle();
        expect(find.text('Ubah kontak'), findsOneWidget);
        expect(data['email'], 'baru@uji.invalid');
        final pw = find.text('Ganti kata sandi').first;
        await tester.ensureVisible(pw);
        await tester.tap(pw);
        await tester.pumpAndSettle();
        final fields = find.byType(TextField);
        await tester.enterText(fields.at(0), 'LamaUji123!');
        await tester.enterText(fields.at(1), 'BaruUji123!');
        await tester.enterText(fields.at(2), 'tidak sama');
        await tester.tap(find.widgetWithText(FilledButton, 'Ganti kata sandi'));
        await tester.pumpAndSettle();
        expect(find.text('Konfirmasi kata sandi tidak sama.'), findsOneWidget);
        expect(passwordCalls, 0);
        await tester.enterText(fields.at(2), 'BaruUji123!');
        await tester.tap(find.widgetWithText(FilledButton, 'Ganti kata sandi'));
        await tester.pumpAndSettle();
        expect(passwordCalls, 1);
        expect(find.byType(TextField), findsNothing);
        expect(methods, contains('PATCH /api/v1/auth/profile'));
        expect(tester.takeException(), isNull);
        await tester.pumpWidget(const SizedBox.shrink());
      },
    );
  }
  testWidgets(
    'attendance activity polls only foreground, refreshes participants and keeps rows on failure',
    (tester) async {
      var calls = 0, refreshes = 0, fail = false;
      final api = await apiFor('GURU', (r) async {
        if (r.url.path.endsWith('/aktivitas')) {
          calls++;
          if (fail) {
            return http.Response(
              jsonEncode({
                'error': {'message': 'Coba lagi'},
              }),
              422,
            );
          }
          return http.Response(
            jsonEncode({
              'data': [
                {
                  'id': 1,
                  'nama': 'Alya Ramadhani',
                  'kelas': 'X-1',
                  'status': 'HADIR',
                  'sumber': 'PRESENSI_QR',
                  'waktu': '2026-12-03T05:15:00Z',
                },
              ],
              'meta': {'total': 1},
            }),
            200,
            headers: {'content-type': 'application/json'},
          );
        }
        if (r.url.path.endsWith('/kelas')) return json([]);
        if (r.url.path.endsWith('/peserta/perbarui')) {
          refreshes++;
          return json({'added': 1, 'total': 2});
        }
        return json({});
      });
      addTearDown(api.close);
      const session = SchoolSession(
        id: 1,
        type: 'ZUHUR',
        status: 'AKTIF',
        openedAt: null,
        closedAt: null,
        onTimeLimit: null,
        openedBy: 'Guru',
        isMine: true,
        summary: AttendanceSummary({}),
      );
      await mount(
        tester,
        Scaffold(
          body: SingleChildScrollView(
            child: AttendanceActivity(
              api: SchoolAttendanceApi(api),
              session: session,
              canRefresh: true,
              onParticipantsChanged: () async {},
            ),
          ),
        ),
      );
      expect(find.text('Alya Ramadhani · X-1'), findsOneWidget);
      expect(find.text('Pindai QR siswa'), findsOneWidget);
      expect(find.text('12:15:00 WIB'), findsOneWidget);
      await tester.tap(find.text('Perbarui peserta Zuhur'));
      await tester.pumpAndSettle();
      expect(refreshes, 1);
      final before = calls;
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
      await tester.pump(const Duration(seconds: 20));
      expect(calls, before);
      fail = true;
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      await tester.pumpAndSettle();
      expect(
        find.text('Pembaruan gagal. Daftar terakhir tetap ditampilkan.'),
        findsOneWidget,
      );
      expect(find.text('Alya Ramadhani · X-1'), findsOneWidget);
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );
  testWidgets(
    'profile failure offers retry and logout; avatar failure preserves identity',
    (tester) async {
      var failure = true, logout = false;
      final api = await apiFor('SISWA', (r) async {
        if (r.url.path.endsWith('/auth/profile')) {
          if (failure) {
            return http.Response(
              jsonEncode({
                'error': {'message': 'Profil belum tersedia'},
              }),
              422,
            );
          }
          return json({
            'name': 'Alya Ramadhani',
            'identitas_login': 'alya',
            'primary_role': 'SISWA',
            'avatar_version': 'missing.jpg',
            'agama': 'ISLAM',
            'jenis_kelamin': 'P',
          });
        }
        return http.Response(
          jsonEncode({
            'error': {'message': 'Foto tidak ditemukan'},
          }),
          404,
        );
      });
      addTearDown(api.close);
      await mount(
        tester,
        Scaffold(
          body: AccountProfileEditor(
            api: api,
            onLogout: () {
              logout = true;
            },
          ),
        ),
      );
      expect(find.text('Keluar'), findsOneWidget);
      await tester.ensureVisible(find.text('Keluar'));
      await tester.tap(find.text('Keluar'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Ya, keluar'));
      await tester.pumpAndSettle();
      expect(logout, true);
      failure = false;
      await tester.tap(find.text('Coba lagi'));
      await tester.pumpAndSettle();
      expect(find.text('Alya Ramadhani'), findsWidgets);
      expect(
        find.text('Foto belum dapat dimuat. Data profil tetap tersedia.'),
        findsOneWidget,
      );
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );
}
