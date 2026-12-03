import 'package:flutter/material.dart';
import '../network/auth_api.dart';
import '../services/urgent_notification_service.dart';
import '../theme.dart';
import 'notification_target.dart';
import 'school_ui.dart';

/// Isi detail bersama; kerangka halaman dimiliki layar siswa/orang tua.
class NotificationDetailBody extends StatelessWidget {
  const NotificationDetailBody({
    super.key,
    required this.data,
    required this.api,
    required this.onRefresh,
    this.parent = false,
  });
  final Map<String, dynamic> data;
  final AuthApi? api;
  final Future<void> Function() onRefresh;
  final bool parent;

  @override
  Widget build(BuildContext context) {
    final category = (data['jenis'] ?? data['category'] ?? '')
        .toString()
        .replaceAll('_', ' ');
    final urgent = isUrgentNotificationItem(data, isParent: parent);
    final timestamp = [
      data['date_time'],
      data['time'],
    ].where((v) => v != null && v.toString().isNotEmpty).join(' • ');
    return Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 540),
        child: RefreshIndicator(
          onRefresh: onRefresh,
          child: ListView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 28),
            children: [
              SchoolCard(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    if (category.isNotEmpty || urgent) ...[
                      Wrap(
                        spacing: 8,
                        runSpacing: 6,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          if (category.isNotEmpty)
                            Text(
                              category.toUpperCase(),
                              style: const TextStyle(
                                color: schoolBlue,
                                fontSize: 12,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          if (urgent)
                            Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 8,
                                vertical: 2,
                              ),
                              decoration: BoxDecoration(
                                color: const Color(0xFFFEF2F2),
                                borderRadius: BorderRadius.circular(999),
                                border: Border.all(
                                  color: const Color(0xFFFECACA),
                                ),
                              ),
                              child: const Text(
                                'PENTING',
                                style: TextStyle(
                                  color: Color(0xFFDC2626),
                                  fontSize: 10.5,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                            ),
                        ],
                      ),
                      const SizedBox(height: 12),
                    ],
                    Text(
                      (data['title'] ?? 'Notifikasi').toString(),
                      style: const TextStyle(
                        color: navy,
                        fontSize: 19,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    if (timestamp.isNotEmpty) ...[
                      const SizedBox(height: 8),
                      Text(
                        timestamp,
                        style: const TextStyle(color: muted, fontSize: 12),
                      ),
                    ],
                    if (parent && data['child_name'] != null) ...[
                      const SizedBox(height: 12),
                      Text(
                        'Siswa: ${data['child_name']}',
                        style: const TextStyle(
                          color: navy,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ],
                    const SizedBox(height: 16),
                    const Divider(),
                    const SizedBox(height: 12),
                    Text(
                      (data['isi'] ?? data['description'] ?? '').toString(),
                      style: const TextStyle(
                        color: navy,
                        fontSize: 14,
                        height: 1.55,
                      ),
                    ),
                  ],
                ),
              ),
              NotificationTarget(
                api: api,
                target: data['target'],
                parent: parent,
              ),
            ],
          ),
        ),
      ),
    );
  }
}
