import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import '../../network/auth_api.dart';
import '../../widgets/shared.dart';
import '../../widgets/school_ui.dart';
import 'profile_body.dart';

class AccountProfileEditor extends StatefulWidget {
  const AccountProfileEditor({
    super.key,
    required this.api,
    required this.onLogout,
    this.teacher = false,
  });
  final AuthApi api;
  final VoidCallback onLogout;
  final bool teacher;
  @override
  State<AccountProfileEditor> createState() => _AccountProfileEditorState();
}

class _AccountProfileEditorState extends State<AccountProfileEditor> {
  Map<String, dynamic>? _data;
  Uint8List? _avatar;
  String? _error;
  bool _busy = false;
  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      Map<String, dynamic> data;
      try {
        data = await widget.api.ownProfile();
      } on AuthError catch (e) {
        if (widget.teacher && e.status == 404) {
          final legacy = await widget.api.send('/guru/profil') as Map;
          data = {...legacy, 'name': legacy['nama'], 'primary_role': 'GURU'};
        } else {
          rethrow;
        }
      }
      Uint8List? bytes;
      String? photoError;
      if (data['avatar_version'] != null) {
        try {
          bytes = await widget.api.avatarBytes();
        } catch (_) {
          photoError = 'Foto belum dapat dimuat. Data profil tetap tersedia.';
        }
      }
      if (mounted) {
        setState(() {
          _data = data;
          _avatar = bytes;
          _error = photoError;
        });
      }
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    }
  }

  Future<void> _action(Future<void> Function() fn, String message) async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      await fn();
      if (!mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(message)));
      await _load();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(e.toString())));
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _edit() async {
    final email = TextEditingController(
          text: _data?['email']?.toString() ?? '',
        ),
        phone = TextEditingController(
          text: _data?['telepon']?.toString() ?? '',
        );
    bool saving = false;
    String? error;
    final route = DialogRoute<void>(
      context: context,
      builder: (dialog) {
        return StatefulBuilder(
          builder: (context, change) => AlertDialog(
            title: const Text('Ubah kontak'),
            content: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  TextField(
                    controller: email,
                    keyboardType: TextInputType.emailAddress,
                    decoration: const InputDecoration(labelText: 'Email'),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: phone,
                    keyboardType: TextInputType.phone,
                    decoration: const InputDecoration(labelText: 'Telepon'),
                  ),
                  if (error != null)
                    Text(error!, style: const TextStyle(color: Colors.red)),
                ],
              ),
            ),
            actions: [
              TextButton(
                onPressed: saving ? null : () => Navigator.pop(dialog),
                child: const Text('Batal'),
              ),
              FilledButton(
                onPressed: saving
                    ? null
                    : () async {
                        change(() => saving = true);
                        try {
                          await widget.api.updateOwnProfile(
                            email.text.trim(),
                            phone.text.trim(),
                          );
                          if (dialog.mounted) Navigator.pop(dialog);
                          await _load();
                        } catch (e) {
                          if (dialog.mounted) {
                            change(() {
                              error = e.toString();
                              saving = false;
                            });
                          }
                        }
                      },
                child: Text(saving ? 'Menyimpan…' : 'Simpan'),
              ),
            ],
          ),
        );
      },
    );

    await Navigator.of(context).push(route);
    await route.completed;
    email.dispose();
    phone.dispose();
  }

  Future<void> _password() async {
    final old = TextEditingController(),
        next = TextEditingController(),
        confirm = TextEditingController();
    bool saving = false;
    String? error;
    final route = DialogRoute<void>(
      context: context,
      builder: (dialog) {
        return StatefulBuilder(
          builder: (context, change) => AlertDialog(
            title: const Text('Ganti kata sandi'),
            content: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  for (final item in [
                    (old, 'Kata sandi lama'),
                    (next, 'Kata sandi baru'),
                    (confirm, 'Konfirmasi kata sandi baru'),
                  ])
                    Padding(
                      padding: const EdgeInsets.only(bottom: 12),
                      child: TextField(
                        controller: item.$1,
                        obscureText: true,
                        decoration: InputDecoration(labelText: item.$2),
                      ),
                    ),
                  if (error != null)
                    Text(error!, style: const TextStyle(color: Colors.red)),
                ],
              ),
            ),
            actions: [
              TextButton(
                onPressed: saving ? null : () => Navigator.pop(dialog),
                child: const Text('Batal'),
              ),
              FilledButton(
                onPressed: saving
                    ? null
                    : () async {
                        if (next.text != confirm.text) {
                          change(
                            () => error = 'Konfirmasi kata sandi tidak sama.',
                          );
                          return;
                        }
                        change(() => saving = true);
                        try {
                          await widget.api.changePassword(
                            old.text,
                            next.text,
                            confirmation: confirm.text,
                          );
                          if (dialog.mounted) Navigator.pop(dialog);
                          if (mounted) {
                            ScaffoldMessenger.of(this.context).showSnackBar(
                              const SnackBar(
                                content: Text(
                                  'Kata sandi diperbarui; sesi perangkat lain dicabut.',
                                ),
                              ),
                            );
                          }
                        } catch (e) {
                          if (dialog.mounted) {
                            change(() {
                              error = e.toString();
                              saving = false;
                            });
                          }
                        }
                      },
                child: Text(saving ? 'Menyimpan…' : 'Ganti kata sandi'),
              ),
            ],
          ),
        );
      },
    );
    await Navigator.of(context).push(route);
    await route.completed;
    old.dispose();
    next.dispose();
    confirm.dispose();
  }

  Future<void> _photo() async {
    try {
      final file = await ImagePicker().pickImage(source: ImageSource.gallery);
      if (file == null) return;
      final bytes = await file.readAsBytes();
      if (bytes.length > 2 * 1024 * 1024) {
        if (mounted) {
          ScaffoldMessenger.of(
            context,
          ).showSnackBar(const SnackBar(content: Text('Foto maksimal 2 MB.')));
        }
        return;
      }
      await _action(
        () => widget.api.updateAvatar(bytes, file.name),
        'Foto profil diperbarui.',
      );
    } catch (_) {
      if (mounted) {
        setState(
          () => _error =
              'Foto belum dapat dibuka. Periksa izin galeri lalu coba lagi.',
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_data == null) {
      return _error == null
          ? const SchoolLoading()
          : Column(
              children: [
                Expanded(
                  child: LoadErrorView(message: _error!, onRetry: _load),
                ),
                Padding(
                  padding: const EdgeInsets.all(16),
                  child: ProfileLogoutButton(onConfirmed: widget.onLogout),
                ),
              ],
            );
    }
    final d = _data!;
    final data = ProfileData(
      name: (d['name'] ?? d['nama'] ?? 'Akun').toString(),
      login: d['identitas_login']?.toString() ?? '',
      roleLabel: (d['primary_role'] ?? 'GURU').toString().replaceAll('_', ' '),
      status: d['status_akun']?.toString(),
      avatar: _avatar,
      identities: [
        for (final row in [
          ('NISN', d['nisn']),
          ('NIS', d['nis']),
          ('NIP', d['nip']),
          ('Kelas', d['classroom']),
          (
            'Jenis kelamin',
            d['jenis_kelamin'] == 'P'
                ? 'Perempuan'
                : d['jenis_kelamin'] == 'L'
                ? 'Laki-laki'
                : null,
          ),
          ('Agama', d['agama']),
        ])
          if (row.$2 != null) (row.$1, row.$2.toString()),
      ],
      identityNote:
          'Data resmi, jenis kelamin, agama, kelas, dan peran dikelola Admin. Hubungi Admin jika ada kesalahan.',
      email: d['email']?.toString(),
      phone: d['telepon']?.toString(),
      roles: List<String>.from(d['roles'] ?? d['peran'] ?? []),
      tasks: [
        for (final name in List<String>.from(d['wali_kelas'] ?? []))
          ('Wali kelas', name, Icons.class_outlined),
        for (final name in List<String>.from(
          d['pembina_ekstrakurikuler'] ?? [],
        ))
          ('Pembina', name, Icons.groups_outlined),
      ],
    );
    return Column(
      children: [
        if (_error != null)
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: Row(
              children: [
                Expanded(
                  child: Text(
                    _error!,
                    style: const TextStyle(color: Colors.red),
                  ),
                ),
                TextButton(onPressed: _load, child: const Text('Coba lagi')),
              ],
            ),
          ),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16),
          child: Wrap(
            spacing: 8,
            children: [
              TextButton.icon(
                onPressed: _busy ? null : _photo,
                icon: const Icon(Icons.photo_camera_outlined),
                label: const Text('Ganti foto'),
              ),
              if (d['avatar_version'] != null)
                TextButton(
                  onPressed: _busy
                      ? null
                      : () async {
                          final yes = await showDialog<bool>(
                            context: context,
                            builder: (c) => AlertDialog(
                              title: const Text('Hapus foto profil?'),
                              actions: [
                                TextButton(
                                  onPressed: () => Navigator.pop(c, false),
                                  child: const Text('Batal'),
                                ),
                                FilledButton(
                                  onPressed: () => Navigator.pop(c, true),
                                  child: const Text('Hapus'),
                                ),
                              ],
                            ),
                          );
                          if (yes == true) {
                            _action(widget.api.removeAvatar, 'Foto dihapus.');
                          }
                        },
                  child: const Text('Hapus foto'),
                ),
            ],
          ),
        ),
        Expanded(
          child: ProfileBody(
            data: data,
            loggingOut: _busy,
            onLogout: widget.onLogout,
            onEditContact: _busy ? null : _edit,
            onChangePassword: _busy ? null : _password,
            onRefresh: _load,
          ),
        ),
      ],
    );
  }
}
