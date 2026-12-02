import 'package:flutter/material.dart';
import '../../network/kasus_api.dart';
import '../../widgets/school_ui.dart';

class OpenHandlingScreen extends StatefulWidget {
  const OpenHandlingScreen({super.key, required this.api});
  final KasusApi api;
  @override
  State<OpenHandlingScreen> createState() => _OpenHandlingScreenState();
}

class _OpenHandlingScreenState extends State<OpenHandlingScreen> {
  final _query = TextEditingController(), _reason = TextEditingController();
  List<Map<String, dynamic>> _students = [];
  int? _student;
  String _source = 'KONSELING';
  String? _error;
  bool _busy = false, _loading = true, _leaving = false;
  @override
  void initState() {
    super.initState();
    _search();
  }

  @override
  void dispose() {
    _query.dispose();
    _reason.dispose();
    super.dispose();
  }

  Future<void> _search() async {
    setState(() => _loading = true);
    try {
      final rows = await widget.api.siswa(query: _query.text.trim());
      if (mounted) {
        setState(() {
          _students = rows;
          _student = null;
          _error = null;
        });
      }
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _save() async {
    if (_busy) return;
    if (_student == null || _reason.text.trim().isEmpty) {
      setState(() => _error = 'Pilih siswa dan isi alasan pembukaan.');
      return;
    }
    setState(() => _busy = true);
    try {
      final row = await widget.api.bukaPenanganan({
        'id_siswa': _student,
        'sumber_pengajuan': _source,
        'alasan_pembukaan': _reason.text.trim(),
      });
      if (mounted) {
        setState(() {
          _leaving = true;
          _busy = false;
        });
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (mounted) Navigator.of(context).pop(row);
        });
      }
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<bool> _mayLeave() async {
    if (_busy) return false;
    if (_reason.text.isEmpty && _student == null) return true;
    return await showDialog<bool>(
          context: context,
          builder: (ctx) => AlertDialog(
            title: const Text('Tutup formulir?'),
            content: const Text('Isian yang belum disimpan akan dibuang.'),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(ctx, false),
                child: const Text('Lanjut mengisi'),
              ),
              FilledButton(
                onPressed: () => Navigator.pop(ctx, true),
                child: const Text('Tutup'),
              ),
            ],
          ),
        ) ??
        false;
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: _leaving || (!_busy && _reason.text.isEmpty && _student == null),
    onPopInvokedWithResult: (didPop, _) async {
      if (!didPop && await _mayLeave() && mounted) {
        setState(() => _leaving = true);
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (mounted) Navigator.of(context).pop();
        });
      }
    },
    child: Scaffold(
      appBar: AppBar(title: const Text('Buka Penanganan Siswa')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          SchoolCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Text(
                  'Penanganan dapat dibuka tanpa laporan pelanggaran. Alasan pembukaan hanya terlihat oleh BK yang berwenang.',
                ),
                const SizedBox(height: 16),
                TextField(
                  controller: _query,
                  enabled: !_busy && !_loading,
                  decoration: InputDecoration(
                    labelText: 'Cari siswa / NISN',
                    suffixIcon: IconButton(
                      tooltip: 'Cari siswa',
                      onPressed: _busy || _loading ? null : _search,
                      icon: const Icon(Icons.search),
                    ),
                  ),
                  onSubmitted: (_) => _search(),
                ),
                if (_loading)
                  const SchoolLoading()
                else
                  DropdownButtonFormField<int>(
                    key: ValueKey(_students),
                    initialValue: _student,
                    isExpanded: true,
                    decoration: const InputDecoration(labelText: 'Siswa'),
                    items: [
                      for (final row in _students)
                        DropdownMenuItem(
                          value: row['id'] as int,
                          child: Text(
                            '${row['nama']} · ${row['nisn']}',
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                    ],
                    onChanged: _busy
                        ? null
                        : (v) => setState(() => _student = v),
                  ),
                const SizedBox(height: 16),
                DropdownButtonFormField<String>(
                  initialValue: _source,
                  decoration: const InputDecoration(
                    labelText: 'Sumber pengajuan',
                  ),
                  items: const [
                    DropdownMenuItem(
                      value: 'KONSELING',
                      child: Text('Kebutuhan konseling'),
                    ),
                    DropdownMenuItem(
                      value: 'RUJUKAN_WALI_KELAS',
                      child: Text('Rujukan wali kelas'),
                    ),
                    DropdownMenuItem(value: 'LAINNYA', child: Text('Lainnya')),
                  ],
                  onChanged: _busy ? null : (v) => setState(() => _source = v!),
                ),
                const SizedBox(height: 16),
                TextField(
                  controller: _reason,
                  enabled: !_busy,
                  maxLength: 191,
                  minLines: 3,
                  maxLines: 5,
                  onChanged: (_) => setState(() {}),
                  decoration: const InputDecoration(
                    labelText: 'Alasan pembukaan (internal BK)',
                  ),
                ),
                if (_error != null)
                  Text(
                    _error!,
                    style: TextStyle(
                      color: Theme.of(context).colorScheme.error,
                    ),
                  ),
                const SizedBox(height: 16),
                FilledButton(
                  onPressed: _busy || _loading ? null : _save,
                  child: Text(_busy ? 'Menyimpan…' : 'Buka penanganan'),
                ),
              ],
            ),
          ),
        ],
      ),
    ),
  );
}
