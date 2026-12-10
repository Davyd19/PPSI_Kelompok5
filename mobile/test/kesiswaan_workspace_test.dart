import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile/network/auth_api.dart';
import 'package:mobile/screens/kesiswaan/kesiswaan_workspace.dart';

class _Storage implements SessionStorage {
  @override
  Future<String?> read() async => null;
  @override
  Future<void> write(String value) async {}
}

http.Response _ok(Object value) => http.Response(jsonEncode({'data': value}), 200,
  headers: {'content-type': 'application/json; charset=utf-8'});

void main() {
  testWidgets('Kesiswaan mobile handles a follow-up proposal without attendance', (tester) async {
    await tester.binding.setSurfaceSize(const Size(1100, 800));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    String? decision;
    final api = AuthApi(baseUrl: 'https://dummy.invalid', storage: _Storage(),
      client: MockClient((request) async {
        if (request.url.path == '/auth/login') { return _ok({
          'access_token': 'test', 'refresh_token': 'refresh',
          'user': {'name': 'Petugas', 'identitas_login': 'petugas',
            'available_roles': ['KESISWAAN'], 'primary_role': 'KESISWAAN'},
        }); }
        if (request.url.path == '/kesiswaan-mobile/reports') { return _ok([]); }
        if (request.url.path == '/kesiswaan-mobile/proposals' && request.method == 'GET') {
          return _ok([{'id': 12, 'jenis': 'USULAN_RUJUKAN', 'status_usulan': 'MENUNGGU',
            'ringkasan_diizinkan': 'Perlu pertemuan',
            'laporan_pelanggaran': {'siswa': {'nama': 'Siswa A'}}}]);
        }
        if (request.url.path == '/kesiswaan-mobile/proposals/12/decision') {
          decision = jsonDecode(request.body)['keputusan'] as String;
          return _ok({'status_usulan': 'DISETUJUI'});
        }
        return http.Response('Not found', 404);
      }));
    addTearDown(api.close);
    await api.login('petugas', 'sandi');
    await tester.pumpWidget(MaterialApp(home: KesiswaanWorkspace(api: api,
      profile: const AccountProfile('Petugas','petugas',['KESISWAAN'],primaryRole:'KESISWAAN'),
      onLogout: () async {})));
    await tester.pumpAndSettle();
    expect(find.text('Presensi'), findsNothing);
    await tester.tap(find.text('Usulan tindak lanjut'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Siswa A'), findsOneWidget);
    await tester.tap(find.textContaining('Siswa A'));
    await tester.pumpAndSettle();
    await tester.enterText(find.widgetWithText(TextField, 'Alasan keputusan *'), 'Disetujui');
    await tester.enterText(find.widgetWithText(TextField, 'Arahan tindak lanjut *'), 'Hubungi wali');
    await tester.tap(find.text('Setujui'));
    await tester.pumpAndSettle();
    expect(decision, 'SETUJUI');
  });
}
