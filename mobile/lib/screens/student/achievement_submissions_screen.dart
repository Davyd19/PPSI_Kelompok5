import 'dart:math';
import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import '../../network/auth_api.dart';
import '../../widgets/shared.dart';
import '../../widgets/school_ui.dart';
import '../../theme.dart';

String _requestId() {
  final random = Random.secure(),
      bytes = List<int>.generate(16, (_) => random.nextInt(256));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  final h = bytes.map((b) => b.toRadixString(16).padLeft(2, '0')).join();
  return '${h.substring(0, 8)}-${h.substring(8, 12)}-${h.substring(12, 16)}-${h.substring(16, 20)}-${h.substring(20)}';
}

const _levels = [
  'SEKOLAH',
  'KECAMATAN',
  'KOTA',
  'PROVINSI',
  'NASIONAL',
  'INTERNASIONAL',
];
const _statusLabels = {
  'DRAF': 'Draf',
  'MENUNGGU': 'Menunggu pemeriksaan',
  'DITERIMA': 'Diterima',
  'DITOLAK': 'Ditolak',
};

class AchievementSubmissionsScreen extends StatefulWidget {
  const AchievementSubmissionsScreen({
    super.key,
    this.api,
    this.embedded = false,
    this.initialId,
  });
  final AuthApi? api;
  final bool embedded;
  final int? initialId;
  @override
  State<AchievementSubmissionsScreen> createState() =>
      _AchievementSubmissionsScreenState();
}

class _AchievementSubmissionsScreenState
    extends State<AchievementSubmissionsScreen> {
  Map<String, dynamic>? _data;
  String? _error;
  String _status = '';
  int _page = 1;
  bool _loading = true;
  @override
  void initState() {
    super.initState();
    _load();
    if (widget.initialId != null && widget.api != null) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _open(widget.initialId);
      });
    }
  }

  Future<void> _load() async {
    if (widget.api == null) {
      setState(() {
        _loading = false;
        _error = 'Pengajuan memerlukan koneksi akun siswa.';
      });
      return;
    }
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final data = await widget.api!.achievementSubmissions(
        page: _page,
        status: _status,
      );
      if (mounted) setState(() => _data = data);
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _open([int? id]) async {
    if (widget.api == null) return;
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => AchievementSubmissionEditor(api: widget.api!, id: id),
      ),
    );
    if (mounted) await _load();
  }

  @override
  Widget build(BuildContext context) {
    final rows = (_data?['data'] as List? ?? []).cast<Map<String, dynamic>>(),
        meta = _data?['meta'] as Map?;
    final body = Column(
      children: [
        Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Text(
                'Pengajuan belum menjadi prestasi resmi sebelum diterima Kesiswaan.',
              ),
              const SizedBox(height: 12),
              FilledButton.icon(
                onPressed: widget.api == null || _loading
                    ? null
                    : () => _open(),
                icon: const Icon(Icons.add),
                label: const Text('Ajukan prestasi individu'),
              ),
              const SizedBox(height: 12),
              DropdownButtonFormField<String>(
                initialValue: _status,
                decoration: const InputDecoration(
                  labelText: 'Status pengajuan',
                ),
                items: [
                  const DropdownMenuItem(
                    value: '',
                    child: Text('Semua status'),
                  ),
                  ..._statusLabels.entries.map(
                    (e) => DropdownMenuItem(value: e.key, child: Text(e.value)),
                  ),
                ],
                onChanged: _loading
                    ? null
                    : (v) {
                        setState(() {
                          _status = v ?? '';
                          _page = 1;
                        });
                        _load();
                      },
              ),
            ],
          ),
        ),
        Expanded(
          child: _loading
              ? const SchoolLoading()
              : _error != null
              ? LoadErrorView(message: _error!, onRetry: _load)
              : RefreshIndicator(
                  onRefresh: _load,
                  child: ListView(
                    padding: const EdgeInsets.fromLTRB(16, 0, 16, 20),
                    physics: const AlwaysScrollableScrollPhysics(),
                    children: [
                      if (rows.isEmpty)
                        const SchoolCard(
                          child: Text(
                            'Belum ada pengajuan untuk pilihan status ini.',
                          ),
                        ),
                      for (final row in rows)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 12),
                          child: SchoolCard(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                Text(
                                  row['judul'] as String,
                                  style: Theme.of(
                                    context,
                                  ).textTheme.titleMedium,
                                ),
                                const SizedBox(height: 8),
                                Text(
                                  '${row['tanggal']} · ${row['tingkat_prestasi']}',
                                ),
                                Text(
                                  _statusLabels[row['status']] ??
                                      row['status'].toString(),
                                ),
                                if (row['catatan_keputusan'] != null)
                                  Text(row['catatan_keputusan'] as String),
                                TextButton(
                                  onPressed: () => _open(row['id'] as int),
                                  child: Text(
                                    row['status'] == 'DRAF'
                                        ? 'Lanjutkan draf'
                                        : 'Lihat pengajuan',
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      Row(
                        children: [
                          Expanded(
                            child: OutlinedButton(
                              onPressed: _page > 1
                                  ? () {
                                      setState(() => _page--);
                                      _load();
                                    }
                                  : null,
                              child: const Text('Sebelumnya'),
                            ),
                          ),
                          const SizedBox(width: 12),
                          Text('$_page'),
                          const SizedBox(width: 12),
                          Expanded(
                            child: OutlinedButton(
                              onPressed:
                                  _page * 25 < (meta?['total'] as num? ?? 0)
                                  ? () {
                                      setState(() => _page++);
                                      _load();
                                    }
                                  : null,
                              child: const Text('Berikutnya'),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
        ),
      ],
    );
    if (widget.embedded) return body;
    return Scaffold(
      backgroundColor: canvas,
      appBar: AppBar(title: const SchoolPageTitle(title: 'Pengajuan Saya')),
      body: body,
    );
  }
}

class AchievementSubmissionEditor extends StatefulWidget {
  const AchievementSubmissionEditor({super.key, required this.api, this.id});
  final AuthApi api;
  final int? id;
  @override
  State<AchievementSubmissionEditor> createState() =>
      _AchievementSubmissionEditorState();
}

class _AchievementSubmissionEditorState
    extends State<AchievementSubmissionEditor> {
  final _form = GlobalKey<FormState>();
  final _title = TextEditingController(),
      _date = TextEditingController(),
      _result = TextEditingController(),
      _description = TextEditingController();
  late final int _generation;
  late final String _request = _requestId();
  int? _id;
  String _level = _levels.first;
  String? _error;
  Map<String, dynamic>? _row;
  Uint8List? _image;
  bool _loading = false, _busy = false, _dirty = false;
  bool get _editable => _row == null || _row!['status'] == 'DRAF';
  @override
  void initState() {
    super.initState();
    _id = widget.id;
    _generation = widget.api.sessionGeneration;
    _date.text = DateTime.now()
        .toUtc()
        .add(const Duration(hours: 7))
        .toIso8601String()
        .substring(0, 10);
    if (_id != null) _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final row = await widget.api.achievementSubmission(_id!);
      if (!mounted) return;
      _title.text = row['judul'] as String;
      _date.text = row['tanggal'] as String;
      _result.text = row['hasil_prestasi'] as String;
      _description.text = row['deskripsi'] as String? ?? '';
      setState(() {
        _row = row;
        _level = row['tingkat_prestasi'] as String;
      });
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  void dispose() {
    _title.dispose();
    _date.dispose();
    _result.dispose();
    _description.dispose();
    super.dispose();
  }

  Future<void> _leave() async {
    if (_busy) return;
    if (_dirty) {
      final leave = await showDialog<bool>(
        context: context,
        builder: (c) => SchoolDialog(
          title: const Text('Tinggalkan formulir?'),
          content: const Text(
            'Perubahan belum dikirim. Draf yang sudah tersimpan tetap dapat dilanjutkan.',
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(c, false),
              child: const Text('Tetap di sini'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(c, true),
              child: const Text('Tinggalkan'),
            ),
          ],
        ),
      );
      if (leave != true || !mounted) return;
    }
    if (mounted) Navigator.pop(context);
  }

  Future<void> _pick() async {
    try {
      final file = await ImagePicker().pickImage(source: ImageSource.gallery);
      if (file == null || !mounted) return;
      if (await file.length() > 5 * 1024 * 1024) {
        throw const AuthError('Foto bukti maksimal 5 MB.');
      }
      final bytes = await file.readAsBytes();
      if (mounted) {
        setState(() {
          _image = bytes;
          _dirty = true;
          _error = null;
        });
      }
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    }
  }

  Future<void> _evidence() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final bytes = await widget.api.achievementEvidence(_id!);
      if (mounted) {
        await showDialog<void>(
          context: context,
          builder: (_) => SchoolDialog(
            title: const Text('Foto bukti pengajuan'),
            content: InteractiveViewer(child: Image.memory(bytes)),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(context),
                child: const Text('Tutup'),
              ),
            ],
          ),
        );
      }
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _save(bool send) async {
    if (_busy || !_form.currentState!.validate()) return;
    if (send && _image == null && _row?['has_attachment'] != true) {
      setState(() => _error = 'Pilih satu foto JPEG/PNG sebagai bukti.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final body = <String, dynamic>{
        'judul': _title.text.trim(),
        'tanggal': _date.text.trim(),
        'tingkat_prestasi': _level,
        'hasil_prestasi': _result.text.trim(),
        'deskripsi': _description.text.trim(),
        if (_id == null) 'client_request_id': _request,
      };
      if (_id != null) {
        final current = await widget.api.achievementSubmission(
          _id!,
          generation: _generation,
        );
        if (!mounted) return;
        if (current['status'] != 'DRAF') {
          _dirty = false;
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              content: Text(
                'Pengajuan sudah terkirim. Lihat status pada Pengajuan Saya.',
              ),
            ),
          );
          Navigator.pop(context);
          return;
        }
      }
      var saved = await widget.api.saveAchievementSubmission(
        body,
        id: _id,
        generation: _generation,
      );
      if (!mounted) return;
      _id = saved['id'] as int;
      _row = saved;
      final fields = Map<String, dynamic>.from(body)
        ..remove('client_request_id');
      if (fields.entries.any((e) => (saved[e.key] ?? '') != (e.value ?? ''))) {
        saved = await widget.api.saveAchievementSubmission(
          fields,
          id: _id,
          generation: _generation,
        );
        if (!mounted) return;
        _row = saved;
      }
      if (_image != null) {
        await widget.api.uploadAchievementEvidence(_id!, _image!, _generation);
        if (!mounted) return;
        _image = null;
        _row!['has_attachment'] = true;
      }
      if (send) {
        _row = await widget.api.submitAchievementDraft(_id!, _generation);
        if (!mounted) return;
      }
      _dirty = false;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            send
                ? 'Pengajuan dikirim untuk diperiksa Kesiswaan.'
                : 'Draf tersimpan.',
          ),
        ),
      );
      Navigator.pop(context);
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  String? _required(String? v) =>
      v == null || v.trim().isEmpty ? 'Wajib diisi.' : null;
  @override
  Widget build(BuildContext context) => PopScope(
    canPop: false,
    onPopInvokedWithResult: (didPop, _) {
      if (!didPop) _leave();
    },
    child: Scaffold(
      backgroundColor: canvas,
      appBar: AppBar(
        leading: IconButton(
          tooltip: 'Kembali',
          onPressed: _busy ? null : _leave,
          icon: const Icon(Icons.arrow_back),
        ),
        title: SchoolPageTitle(
          title: _editable ? 'Pengajuan Prestasi' : 'Detail Pengajuan',
        ),
      ),
      body: _loading
          ? const SchoolLoading()
          : _id != null && _row == null
          ? LoadErrorView(
              message: _error ?? 'Pengajuan belum dapat dimuat.',
              onRetry: _load,
            )
          : Form(
              key: _form,
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  if (_error != null)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 12),
                      child: Text(
                        _error!,
                        style: TextStyle(
                          color: Theme.of(context).colorScheme.error,
                        ),
                      ),
                    ),
                  if (_row != null)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 12),
                      child: Text(
                        'Status: ${_statusLabels[_row!['status']] ?? _row!['status']}',
                      ),
                    ),
                  const Text(
                    'Untuk prestasi individu non-ekskul milik sendiri. Prestasi tim atau ekskul dicatat staf berwenang.',
                  ),
                  const SizedBox(height: 16),
                  TextFormField(
                    controller: _title,
                    enabled: _editable && !_busy,
                    maxLength: 191,
                    decoration: const InputDecoration(
                      labelText: 'Nama kompetisi/penghargaan *',
                    ),
                    validator: _required,
                    onChanged: (_) => _dirty = true,
                  ),
                  const SizedBox(height: 12),
                  TextFormField(
                    controller: _date,
                    enabled: _editable && !_busy,
                    decoration: const InputDecoration(
                      labelText: 'Tanggal prestasi (YYYY-MM-DD) *',
                    ),
                    validator: (v) =>
                        RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(v ?? '')
                        ? null
                        : 'Gunakan YYYY-MM-DD.',
                    onChanged: (_) => _dirty = true,
                  ),
                  const SizedBox(height: 12),
                  DropdownButtonFormField<String>(
                    initialValue: _level,
                    decoration: const InputDecoration(
                      labelText: 'Tingkat prestasi *',
                    ),
                    items: _levels
                        .map((v) => DropdownMenuItem(value: v, child: Text(v)))
                        .toList(),
                    onChanged: !_editable || _busy
                        ? null
                        : (v) => setState(() {
                            _level = v!;
                            _dirty = true;
                          }),
                  ),
                  const SizedBox(height: 12),
                  TextFormField(
                    controller: _result,
                    enabled: _editable && !_busy,
                    maxLength: 191,
                    decoration: const InputDecoration(
                      labelText: 'Hasil prestasi *',
                      hintText: 'Misalnya Juara 2',
                    ),
                    validator: _required,
                    onChanged: (_) => _dirty = true,
                  ),
                  const SizedBox(height: 12),
                  TextFormField(
                    controller: _description,
                    enabled: _editable && !_busy,
                    maxLength: 16000,
                    minLines: 3,
                    maxLines: 6,
                    decoration: const InputDecoration(
                      labelText: 'Deskripsi (opsional)',
                    ),
                    onChanged: (_) => _dirty = true,
                  ),
                  const SizedBox(height: 12),
                  if (_image != null)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 12),
                      child: Image.memory(
                        _image!,
                        height: 180,
                        errorBuilder: (_, _, _) => const Text(
                          'Pratinjau tidak tersedia; server tetap memeriksa format gambar.',
                        ),
                      ),
                    ),
                  if (_editable)
                    OutlinedButton.icon(
                      onPressed: _busy ? null : _pick,
                      icon: const Icon(Icons.image_outlined),
                      label: Text(
                        _image != null || _row?['has_attachment'] == true
                            ? 'Ganti foto bukti'
                            : 'Pilih foto JPEG/PNG (maksimal 5 MB)',
                      ),
                    ),
                  if (_row?['has_attachment'] == true)
                    TextButton(
                      onPressed: _busy ? null : _evidence,
                      child: const Text('Lihat bukti tersimpan'),
                    ),
                  if (_row?['catatan_keputusan'] != null)
                    SchoolCard(
                      child: Text(
                        'Catatan pemeriksa: ${_row!['catatan_keputusan']}',
                      ),
                    ),
                  if (_editable) ...[
                    const SizedBox(height: 20),
                    OutlinedButton(
                      onPressed: _busy ? null : () => _save(false),
                      child: const Text('Simpan draf'),
                    ),
                    const SizedBox(height: 8),
                    FilledButton(
                      onPressed: _busy ? null : () => _save(true),
                      child: Text(_busy ? 'Menyimpan…' : 'Kirim pengajuan'),
                    ),
                  ],
                ],
              ),
            ),
    ),
  );
}
