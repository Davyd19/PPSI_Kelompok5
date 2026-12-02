import '../../widgets/notification_detail_body.dart';
import '../../widgets/school_ui.dart';
import 'package:flutter/material.dart';
import '../../network/auth_api.dart';
import '../../theme.dart';
import '../../widgets/shared.dart';

class NotificationDetailScreen extends StatefulWidget {
  const NotificationDetailScreen({
    super.key,
    this.api,
    required this.notificationId,
  });
  final AuthApi? api;
  final int notificationId;

  @override
  State<NotificationDetailScreen> createState() =>
      _NotificationDetailScreenState();
}

class _NotificationDetailScreenState extends State<NotificationDetailScreen> {
  bool _loading = true;
  String? _error;
  Map<String, dynamic>? _data;

  @override
  void initState() {
    super.initState();
    _loadDetail();
  }

  Future<void> _loadDetail() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      if (widget.api != null) {
        final res = await widget.api!.studentNotificationDetail(
          widget.notificationId,
        );
        if (mounted) setState(() => _data = res);
      } else {
        if (mounted) setState(() => _data = {});
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = e.toString();
          _data = null;
        });
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: canvas,
    appBar: AppBar(title: const Text('Detail Notifikasi')),
    body: _loading
        ? const SchoolLoading()
        : _error != null
        ? LoadErrorView(message: _error!, onRetry: _loadDetail)
        : NotificationDetailBody(
            data: _data ?? {},
            api: widget.api,
            onRefresh: _loadDetail,
            parent: false,
          ),
  );
}
