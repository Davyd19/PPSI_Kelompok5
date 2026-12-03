import 'dart:async';
import 'dart:convert';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile/network/auth_api.dart';

class MemoryStorage implements SessionStorage {
  String? value;
  @override
  Future<String?> read() async => value;
  @override
  Future<void> write(String value) async => this.value = value;
}

http.Response response(Object data, [int status = 200]) =>
    http.Response(jsonEncode({'data': data}), status);
Map<String, Object> session(String who) => {
  'access_token': 'access-$who',
  'refresh_token': 'refresh-$who',
  'user': {
    'name': who,
    'identitas_login': who,
    'available_roles': ['SISWA'],
  },
};
void main() {
  for (final endpoint in ['/auth/refresh', '/auth/password']) {
    test('late $endpoint cannot replace B tokens', () async {
      final delayed = Completer<http.Response>(), started = Completer<void>();
      final storage = MemoryStorage();
      final api = AuthApi(
        storage: storage,
        baseUrl: 'https://dummy.invalid',
        client: MockClient((req) async {
          if (req.url.path == '/auth/login') {
            return response(
              session(
                (jsonDecode(req.body) as Map)['identitas_akun'] as String,
              ),
            );
          }
          if (req.url.path == '/auth/logout') return http.Response('', 204);
          if (req.url.path == endpoint) {
            started.complete();
            return delayed.future;
          }
          if (req.headers['Authorization'] == 'Bearer access-A') {
            return http.Response('{"error":{"message":"expired"}}', 401);
          }
          if (req.url.path == '/auth/me') {
            return response(session('B')['user']!);
          }
          throw StateError('Unexpected request');
        }),
      );
      await api.login('A', 'dummy-password');
      final pending = endpoint.endsWith('password')
          ? api.changePassword('old-dummy', 'new-dummy-password')
          : api.profile();
      final checked = expectLater(
        pending,
        throwsA(isA<AuthError>().having((e) => e.status, 'status', 409)),
      );
      await started.future;
      await api.logout();
      await api.login('B', 'dummy-password');
      delayed.complete(response(session('late-A')));
      await checked;
      expect((await api.profile()).identity, 'B');
      expect(storage.value, contains('refresh-B'));
      api.close();
    });
  }
  for (final status in [200, 401]) {
    test('late $status from A cannot return data or replay under B', () async {
      final delayed = Completer<http.Response>(), started = Completer<void>();
      final authorizations = <String?>[];
      final storage = MemoryStorage();
      final api = AuthApi(
        storage: storage,
        baseUrl: 'https://dummy.invalid',
        client: MockClient((req) async {
          if (req.url.path == '/auth/login') {
            return response(
              session(
                (jsonDecode(req.body) as Map)['identitas_akun'] as String,
              ),
            );
          }
          if (req.url.path == '/auth/logout') return http.Response('', 204);
          if (req.url.path.endsWith('/register')) {
            authorizations.add(req.headers['Authorization']);
            started.complete();
            return delayed.future;
          }
          if (req.url.path == '/auth/me') {
            return response(session('B')['user']!);
          }
          throw StateError('Unexpected request ${req.url.path}');
        }),
      );
      await api.login('A', 'dummy-password');
      final pending = api.studentRegisterExtracurricular(7);
      final check = expectLater(
        pending,
        throwsA(isA<AuthError>().having((e) => e.status, 'status', 409)),
      );
      await started.future;
      await api.logout();
      await api.login('B', 'dummy-password');
      delayed.complete(
        status == 200
            ? response({'status': 'success'})
            : http.Response('{"error":{"message":"expired"}}', 401),
      );
      await check;
      expect(authorizations, ['Bearer access-A']);
      expect((await api.profile()).identity, 'B');
      expect(storage.value, contains('refresh-B'));
      api.close();
    });
  }
  test('401 retries once after rotation within the same session', () async {
    var calls = 0;
    final api = AuthApi(
      storage: MemoryStorage(),
      baseUrl: 'https://dummy.invalid',
      client: MockClient((req) async {
        if (req.url.path == '/auth/login') return response(session('A'));
        if (req.url.path == '/auth/refresh') {
          return response({
            'access_token': 'rotated-A',
            'refresh_token': 'new-A',
          });
        }
        calls++;
        if (calls == 1) {
          return http.Response('{"error":{"message":"expired"}}', 401);
        }
        expect(req.headers['Authorization'], 'Bearer rotated-A');
        return response({'status': 'success'});
      }),
    );
    await api.login('A', 'dummy-password');
    expect(await api.studentRegisterExtracurricular(7), {'status': 'success'});
    expect(calls, 2);
    api.close();
  });
}
