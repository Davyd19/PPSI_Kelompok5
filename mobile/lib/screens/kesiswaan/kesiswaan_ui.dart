import 'package:flutter/material.dart';

import '../../theme.dart';
import '../../widgets/school_ui.dart';

/// Kartu catatan Kesiswaan dengan hierarki yang sama pada seluruh daftar.
class KesiswaanRecordCard extends StatelessWidget {
  const KesiswaanRecordCard({
    super.key,
    required this.title,
    required this.subtitle,
    required this.icon,
    this.status,
    this.onTap,
  });

  final String title, subtitle;
  final IconData icon;
  final Object? status;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final accent = status == null
        ? PortalTone.of(context).color
        : schoolStatusColor(status);
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: SchoolCard(
        padding: EdgeInsets.zero,
        child: InkWell(
          borderRadius: BorderRadius.circular(16),
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(
                  width: 4,
                  height: 58,
                  decoration: BoxDecoration(
                    color: accent,
                    borderRadius: BorderRadius.circular(4),
                  ),
                ),
                const SizedBox(width: 12),
                CircleAvatar(
                  radius: 20,
                  backgroundColor: accent.withValues(alpha: .10),
                  child: Icon(icon, color: accent, size: 20),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        title,
                        style: const TextStyle(
                          color: navy,
                          fontWeight: FontWeight.w700,
                          fontSize: 14,
                        ),
                      ),
                      const SizedBox(height: 5),
                      Text(
                        subtitle,
                        style: const TextStyle(color: muted, fontSize: 12),
                      ),
                      if (status != null) ...[
                        const SizedBox(height: 9),
                        SchoolStatus(status),
                      ],
                    ],
                  ),
                ),
                if (onTap != null)
                  const Padding(
                    padding: EdgeInsets.only(top: 12),
                    child: Icon(Icons.chevron_right, color: muted),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class KesiswaanDetailRow extends StatelessWidget {
  const KesiswaanDetailRow(
    this.label,
    this.value, {
    super.key,
    required this.icon,
  });
  final String label, value;
  final IconData icon;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: 12),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(icon, size: 18, color: PortalTone.of(context).color),
        const SizedBox(width: 10),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(label, style: const TextStyle(color: muted, fontSize: 11)),
              const SizedBox(height: 2),
              Text(
                value.isEmpty ? '–' : value,
                style: const TextStyle(color: navy),
              ),
            ],
          ),
        ),
      ],
    ),
  );
}
