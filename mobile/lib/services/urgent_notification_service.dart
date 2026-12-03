import 'dart:convert';

import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Penyimpanan daftar ID notifikasi urgent yang sudah pernah ditampilkan pop-up
/// agar tiap notifikasi hanya muncul satu kali per akun.
abstract interface class UrgentSeenStorage {
  Future<Set<int>> readSeenIds(String accountKey);
  Future<void> markSeenIds(String accountKey, Iterable<int> ids);
}

class SecureUrgentSeenStorage implements UrgentSeenStorage {
  SecureUrgentSeenStorage();

  static const _storage = FlutterSecureStorage(
    iOptions: IOSOptions(
      accessibility: KeychainAccessibility.first_unlock_this_device,
    ),
  );
  static const _prefix = 'ppsik5.urgent_notif.seen.v1.';
  static const _maxStoredIds = 300;

  // Fallback memori bila platform channel tidak tersedia (mis. pada widget test).
  static final Map<String, Set<int>> _memoryFallback = {};

  @override
  Future<Set<int>> readSeenIds(String accountKey) async {
    final key = '$_prefix$accountKey';
    try {
      final raw = await _storage.read(key: key);
      if (raw == null || raw.isEmpty) {
        return {...?_memoryFallback[key]};
      }
      final decoded = jsonDecode(raw);
      if (decoded is List) {
        final ids = decoded
            .map((e) => int.tryParse(e.toString()))
            .whereType<int>()
            .toSet();
        _memoryFallback[key] = ids;
        return ids;
      }
    } on MissingPluginException {
      return {...?_memoryFallback[key]};
    } on PlatformException {
      return {...?_memoryFallback[key]};
    } catch (_) {
      return {...?_memoryFallback[key]};
    }
    return {...?_memoryFallback[key]};
  }

  @override
  Future<void> markSeenIds(String accountKey, Iterable<int> ids) async {
    final key = '$_prefix$accountKey';
    final current = await readSeenIds(accountKey);
    current.addAll(ids);
    final trimmed = current.length > _maxStoredIds
        ? current.toList().sublist(current.length - _maxStoredIds).toSet()
        : current;
    _memoryFallback[key] = trimmed;
    try {
      await _storage.write(key: key, value: jsonEncode(trimmed.toList()));
    } on MissingPluginException {
      // Abaikan pada lingkungan pengujian tanpa plugin native.
    } on PlatformException {
      // Abaikan kegagalan penyimpanan platform agar UI tetap berjalan lancar.
    }
  }

  static void clearMemoryForTest() => _memoryFallback.clear();
}

/// Evaluasi apakah item notifikasi bersifat urgent sesuai aturan bisnis Siswa & Orang Tua.
bool isUrgentNotificationItem(
  Map<String, dynamic> item, {
  required bool isParent,
}) {
  if (item['urgent'] is bool) return item['urgent'] as bool;
  final type = (item['type'] ?? item['jenis'] ?? item['category'] ?? '')
      .toString()
      .toUpperCase();
  final title = (item['title'] ?? '').toString();
  final body = (item['description'] ?? item['isi'] ?? '').toString();

  if (type == 'PRESENSI') {
    return RegExp(r'\b(ALFA|TERLAMBAT)\b', caseSensitive: false).hasMatch(body);
  }
  if (type == 'PENANGANAN') return true;
  if (!isParent) {
    if (type == 'EKSKUL') return true;
    if (type == 'TUGAS_EKSKUL') {
      return !RegExp(r'berakhir', caseSensitive: false).hasMatch(title);
    }
  }
  return false;
}

/// Jembatan ke Android NotificationManager untuk menampilkan notifikasi di Notification Bar HP.
class NativeUrgentNotificationBridge {
  const NativeUrgentNotificationBridge();

  static const _channel = MethodChannel(
    'com.kelompok5.mobile/urgent_notifications',
  );

  Future<void> initialize({void Function(int notificationId)? onTap}) async {
    _channel.setMethodCallHandler((call) async {
      if (call.method == 'onNotificationTapped') {
        final id = int.tryParse(call.arguments?.toString() ?? '');
        if (id != null && id > 0) onTap?.call(id);
      }
    });
    try {
      await _channel.invokeMethod<void>('requestPermission');
      final launchedId = await _channel.invokeMethod<int>(
        'consumeLaunchNotificationId',
      );
      if (launchedId != null && launchedId > 0) {
        onTap?.call(launchedId);
      }
    } on MissingPluginException {
      // Aman pada widget test / platform non-Android.
    } on PlatformException {
      // Aman jika izin ditolak pengguna.
    }
  }

  Future<void> showSystemNotification({
    required int id,
    required String title,
    required String body,
  }) async {
    try {
      await _channel.invokeMethod<void>('showUrgentNotification', {
        'id': id,
        'title': title,
        'body': body,
      });
    } on MissingPluginException {
      // Aman pada widget test / platform non-Android.
    } on PlatformException {
      // Aman jika izin notifikasi sistem dinonaktifkan.
    }
  }

  void dispose() {
    _channel.setMethodCallHandler(null);
  }
}
