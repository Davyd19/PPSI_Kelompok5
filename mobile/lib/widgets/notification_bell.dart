import 'package:flutter/material.dart';

class NotificationBell extends StatefulWidget {
  const NotificationBell({
    super.key,
    required this.load,
    required this.onPressed,
  });
  final Future<Map<String, dynamic>> Function() load;
  final VoidCallback onPressed;
  @override
  State<NotificationBell> createState() => _NotificationBellState();
}

class _NotificationBellState extends State<NotificationBell> {
  late final Future<Map<String, dynamic>> _data = widget.load();
  @override
  Widget build(BuildContext context) => FutureBuilder<Map<String, dynamic>>(
    future: _data,
    builder: (context, snapshot) {
      final count = (snapshot.data?['unread_count'] as num?)?.toInt() ?? 0;
      return IconButton(
        tooltip: snapshot.hasError
            ? 'Notifikasi — buka untuk mencoba lagi'
            : count > 0
            ? 'Notifikasi, $count belum dibaca'
            : 'Notifikasi',
        onPressed: widget.onPressed,
        icon: Badge(
          isLabelVisible: count > 0,
          label: Text(count > 99 ? '99+' : '$count'),
          child: const Icon(Icons.notifications_none_outlined),
        ),
      );
    },
  );
}
