import 'dart:typed_data';
import 'package:flutter/material.dart';
import '../network/auth_api.dart';
import '../theme.dart';

class AccountAvatar extends StatefulWidget {
  const AccountAvatar({
    super.key,
    required this.api,
    this.radius = 16,
    this.initials,
  });
  final AuthApi api;
  final double radius;
  final String? initials;
  @override
  State<AccountAvatar> createState() => _AccountAvatarState();
}

class _AccountAvatarState extends State<AccountAvatar> {
  Uint8List? _image;
  String? _initials;
  int _ticket = 0;
  @override
  void initState() {
    super.initState();
    widget.api.profileChanges.addListener(_load);
    _load();
  }

  @override
  void dispose() {
    widget.api.profileChanges.removeListener(_load);
    super.dispose();
  }

  Future<void> _load() async {
    final ticket = ++_ticket;
    try {
      final profile = await widget.api.ownProfile();
      final image = profile['avatar_version'] == null
          ? null
          : await widget.api.avatarBytes();
      if (mounted && ticket == _ticket) {
        setState(() {
          _image = image;
          _initials = profile['name']
              ?.toString()
              .split(' ')
              .take(2)
              .map((s) => s.isEmpty ? '' : s[0])
              .join();
        });
      }
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) => CircleAvatar(
    radius: widget.radius,
    backgroundColor: soft,
    backgroundImage: _image == null ? null : MemoryImage(_image!),
    child: _image != null
        ? null
        : (_initials ?? widget.initials) == null
        ? const Icon(Icons.person_outline, color: navy)
        : Text(
            (_initials ?? widget.initials)!,
            style: const TextStyle(color: navy, fontSize: 12),
          ),
  );
}
