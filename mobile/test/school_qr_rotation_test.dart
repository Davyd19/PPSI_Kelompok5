import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/network/school_attendance_api.dart';

Map<String, dynamic> _json({required DateTime now, required int rotateIn}) => {
  'kode': 'SIMK-PRESENSI:1:123:${'A' * 43}',
  'berlaku_mulai': now.subtract(const Duration(minutes: 1)).toIso8601String(),
  'berlaku_sampai': now.add(const Duration(minutes: 10)).toIso8601String(),
  'waktu_server': now.toIso8601String(),
  'kode_berganti_pada': now
      .add(Duration(seconds: rotateIn))
      .toIso8601String(),
  'interval_detik': 20,
};

void main() {
  test('QR token reads rotation time and interval from the server', () {
    final token = QrToken.fromJson(_json(now: DateTime.now(), rotateIn: 15));
    expect(token.intervalSeconds, 20);
    expect(token.isActive, isTrue);
    expect(token.needsRotate, isFalse);
    expect(token.untilRotate.inSeconds, inInclusiveRange(13, 15));
  });

  test('QR token asks for a new code once its period has ended', () {
    final token = QrToken.fromJson(_json(now: DateTime.now(), rotateIn: -1));
    expect(token.needsRotate, isTrue);
    expect(token.untilRotate, Duration.zero);
  });

  test('server clock offset is respected for rotation', () {
    // Server is 30 s ahead of the device: a code that rotates 10 s after the
    // server time must still be considered current on the device.
    final server = DateTime.now().add(const Duration(seconds: 30));
    final token = QrToken.fromJson(_json(now: server, rotateIn: 10));
    expect(token.needsRotate, isFalse);
    expect(token.untilRotate.inSeconds, inInclusiveRange(8, 10));
  });
}
