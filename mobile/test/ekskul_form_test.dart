import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/widgets/ekskul_ui.dart';

void main() {
  test('jam yang diketik dirapikan ke HH:MM', () {
    expect(normalizeTime('15'), '15:00');
    expect(normalizeTime('7'), '07:00');
    expect(normalizeTime('15.30'), '15:30');
    expect(normalizeTime('15,30'), '15:30');
    expect(normalizeTime('15:30'), '15:30');
    expect(normalizeTime('1530'), '15:30');
    expect(normalizeTime('930'), '09:30');
    expect(normalizeTime('15.3'), '15:30');
    expect(normalizeTime(' 16 30 '), '16:30');
    expect(normalizeTime('15:30:00'), '15:30');
  });

  test('jam yang tidak masuk akal ditolak', () {
    expect(normalizeTime('24'), isNull);
    expect(normalizeTime('15:60'), isNull);
    expect(normalizeTime('jam tiga'), isNull);
    expect(normalizeTime(''), isNull);
  });

  test('tanggal diketik dengan berbagai format menjadi YYYY-MM-DD', () {
    expect(normalizeDate('2026-11-30'), '2026-11-30');
    expect(normalizeDate('30/11/2026'), '2026-11-30');
    expect(normalizeDate('3-1-2027'), '2027-01-03');
    expect(normalizeDate('30.11.2026'), '2026-11-30');
    expect(normalizeDate('31/02/2026'), isNull);
    expect(normalizeDate('besok'), isNull);
  });
}
