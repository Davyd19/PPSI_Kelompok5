import 'package:flutter/material.dart';

import '../theme.dart';

sealed class UrgentDialogAction {
  const UrgentDialogAction();
}

class OpenUrgentDetail extends UrgentDialogAction {
  const OpenUrgentDetail(this.notificationId, {this.childId});
  final int notificationId;
  final int? childId;
}

class OpenUrgentInbox extends UrgentDialogAction {
  const OpenUrgentInbox();
}

Future<UrgentDialogAction?> showUrgentNotificationDialog({
  required BuildContext context,
  required List<Map<String, dynamic>> items,
  required bool isParent,
}) {
  return showDialog<UrgentDialogAction>(
    context: context,
    barrierDismissible: false,
    builder: (ctx) => UrgentNotificationDialog(
      items: items,
      isParent: isParent,
    ),
  );
}

class UrgentNotificationDialog extends StatelessWidget {
  const UrgentNotificationDialog({
    super.key,
    required this.items,
    required this.isParent,
  });

  final List<Map<String, dynamic>> items;
  final bool isParent;

  static const _urgentRed = Color(0xFFDC2626);
  static const _urgentBg = Color(0xFFFEF2F2);
  static const _urgentBorder = Color(0xFFFECACA);

  @override
  Widget build(BuildContext context) {
    final single = items.length == 1 ? items.first : null;
    return Dialog(
      backgroundColor: Colors.white,
      surfaceTintColor: Colors.transparent,
      insetPadding: const EdgeInsets.symmetric(horizontal: 20, vertical: 24),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 420),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 20, 20, 16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Container(
                    width: 42,
                    height: 42,
                    decoration: BoxDecoration(
                      color: _urgentBg,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: _urgentBorder),
                    ),
                    child: const Icon(
                      Icons.notification_important_rounded,
                      color: _urgentRed,
                      size: 22,
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'PEMBERITAHUAN PENTING',
                          style: TextStyle(
                            color: _urgentRed,
                            fontSize: 11,
                            fontWeight: FontWeight.w800,
                            letterSpacing: 0.6,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          single != null
                              ? _categoryLabel(single)
                              : '${items.length} Notifikasi Penting Baru',
                          style: const TextStyle(
                            color: muted,
                            fontSize: 12,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 16),
              if (single != null)
                Flexible(
                  child: SingleChildScrollView(
                    child: _SingleUrgentContent(
                      item: single,
                      isParent: isParent,
                    ),
                  ),
                )
              else
                Flexible(
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxHeight: 300),
                    child: ListView.separated(
                      shrinkWrap: true,
                      itemCount: items.length,
                      separatorBuilder: (_, _) => const SizedBox(height: 10),
                      itemBuilder: (ctx, i) {
                        final it = items[i];
                        return _UrgentListTile(
                          item: it,
                          isParent: isParent,
                          onTap: () {
                            final id = _parseId(it['id']);
                            if (id != null) {
                              Navigator.of(ctx).pop(
                                OpenUrgentDetail(
                                  id,
                                  childId: _parseId(it['child_id']),
                                ),
                              );
                            }
                          },
                        );
                      },
                    ),
                  ),
                ),
              const SizedBox(height: 18),
              Row(
                mainAxisAlignment: MainAxisAlignment.end,
                children: [
                  TextButton(
                    onPressed: () => Navigator.of(context).pop(null),
                    child: const Text('Nanti'),
                  ),
                  const SizedBox(width: 8),
                  FilledButton.icon(
                    style: FilledButton.styleFrom(
                      backgroundColor: navy,
                      foregroundColor: Colors.white,
                    ),
                    icon: Icon(
                      single != null
                          ? Icons.arrow_forward_rounded
                          : Icons.notifications_active_outlined,
                      size: 18,
                    ),
                    label: Text(
                      single != null ? 'Lihat Detail' : 'Lihat Semua',
                    ),
                    onPressed: () {
                      if (single != null) {
                        final id = _parseId(single['id']);
                        if (id != null) {
                          Navigator.of(context).pop(
                            OpenUrgentDetail(
                              id,
                              childId: _parseId(single['child_id']),
                            ),
                          );
                          return;
                        }
                      }
                      Navigator.of(context).pop(const OpenUrgentInbox());
                    },
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  static String _categoryLabel(Map<String, dynamic> item) {
    final raw = (item['category'] ?? item['type'] ?? 'Notifikasi')
        .toString()
        .replaceAll('_', ' ');
    final time = item['time_ago']?.toString();
    return time != null && time.isNotEmpty ? '$raw • $time' : raw;
  }

  static int? _parseId(dynamic raw) {
    final v = int.tryParse(raw?.toString() ?? '');
    return v != null && v > 0 ? v : null;
  }
}

class _SingleUrgentContent extends StatelessWidget {
  const _SingleUrgentContent({required this.item, required this.isParent});
  final Map<String, dynamic> item;
  final bool isParent;

  @override
  Widget build(BuildContext context) {
    final childName = item['child_name']?.toString();
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: canvas,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: line),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (isParent && childName != null && childName.isNotEmpty) ...[
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(8),
                border: Border.all(color: line),
              ),
              child: Text(
                'Siswa: $childName',
                style: const TextStyle(
                  color: navy,
                  fontSize: 12,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
            const SizedBox(height: 10),
          ],
          Text(
            (item['title'] ?? 'Pemberitahuan Penting').toString(),
            style: const TextStyle(
              color: navy,
              fontSize: 16,
              fontWeight: FontWeight.w700,
              height: 1.3,
            ),
          ),
          const SizedBox(height: 8),
          Text(
            (item['description'] ?? item['isi'] ?? '').toString(),
            style: const TextStyle(
              color: navy,
              fontSize: 13.5,
              height: 1.5,
            ),
          ),
        ],
      ),
    );
  }
}

class _UrgentListTile extends StatelessWidget {
  const _UrgentListTile({
    required this.item,
    required this.isParent,
    required this.onTap,
  });

  final Map<String, dynamic> item;
  final bool isParent;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final childName = item['child_name']?.toString();
    return Material(
      color: canvas,
      borderRadius: BorderRadius.circular(12),
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: line),
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    if (isParent && childName != null && childName.isNotEmpty)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 4),
                        child: Text(
                          'Siswa: $childName',
                          style: const TextStyle(
                            color: brandMid,
                            fontSize: 11.5,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ),
                    Text(
                      (item['title'] ?? 'Notifikasi').toString(),
                      style: const TextStyle(
                        color: navy,
                        fontSize: 14,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      (item['description'] ?? item['isi'] ?? '').toString(),
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        color: muted,
                        fontSize: 12.5,
                        height: 1.4,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              const Icon(Icons.chevron_right, color: muted, size: 20),
            ],
          ),
        ),
      ),
    );
  }
}
