import 'package:flutter/material.dart';
import '../../network/auth_api.dart';
import '../../widgets/school_ui.dart';
import 'kesiswaan_ui.dart';

class KesiswaanProposals extends StatefulWidget {
  const KesiswaanProposals({super.key, required this.api});
  final AuthApi api;
  @override
  State<KesiswaanProposals> createState() => _KesiswaanProposalsState();
}

class _KesiswaanProposalsState extends State<KesiswaanProposals> {
  List<dynamic> _items = [];
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final response = await widget.api.send('/kesiswaan-mobile/proposals');
      if (mounted) {
        setState(() => _items = List<dynamic>.from(response as List));
      }
    } catch (e) {
      if (mounted) {
        setState(() => _error = e.toString());
      }
    } finally {
      if (mounted) {
        setState(() => _busy = false);
      }
    }
  }

  Future<void> _decide(Map<String, dynamic> item) async {
    var reason = '';
    var instruction = '';
    try {
      final action = await showDialog<String>(
        context: context,
        builder: (dialog) => SchoolDialog(
          title: Text('Usulan #${item['id']}'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                KesiswaanDetailRow(
                  'Jenis',
                  '${item['jenis'] ?? '-'}',
                  icon: Icons.category_outlined,
                ),
                KesiswaanDetailRow(
                  'Siswa',
                  '${item['penanganan_siswa']?['siswa']?['nama'] ?? item['laporan_pelanggaran']?['siswa']?['nama'] ?? '-'}',
                  icon: Icons.person_outline,
                ),
                KesiswaanDetailRow(
                  'Ringkasan',
                  '${item['ringkasan_diizinkan'] ?? item['penanganan_siswa']?['ringkasan_diizinkan'] ?? '-'}',
                  icon: Icons.notes_outlined,
                ),
                SchoolStatus(item['status_usulan']),
                if (item['status_usulan'] == 'MENUNGGU')
                  TextField(
                    onChanged: (value) => reason = value,
                    maxLines: 2,
                    maxLength: 20000,
                    decoration: const InputDecoration(
                      labelText: 'Alasan keputusan *',
                    ),
                  ),
                if (item['status_usulan'] == 'MENUNGGU')
                  TextField(
                    onChanged: (value) => instruction = value,
                    maxLines: 2,
                    maxLength: 20000,
                    decoration: const InputDecoration(
                      labelText: 'Arahan tindak lanjut *',
                    ),
                  ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(dialog),
              child: Text(
                item['status_usulan'] == 'MENUNGGU' ? 'Batal' : 'Tutup',
              ),
            ),
            if (item['status_usulan'] == 'MENUNGGU')
              TextButton(
                onPressed: () {
                  if (reason.trim().isNotEmpty &&
                      instruction.trim().isNotEmpty) {
                    Navigator.pop(dialog, 'MINTA_REVISI');
                  }
                },
                child: const Text('Minta revisi'),
              ),
            if (item['status_usulan'] == 'MENUNGGU')
              TextButton(
                onPressed: () {
                  if (reason.trim().isNotEmpty &&
                      instruction.trim().isNotEmpty) {
                    Navigator.pop(dialog, 'TOLAK');
                  }
                },
                child: const Text('Tolak'),
              ),
            if (item['status_usulan'] == 'MENUNGGU')
              FilledButton(
                onPressed: () {
                  if (reason.trim().isNotEmpty &&
                      instruction.trim().isNotEmpty) {
                    Navigator.pop(dialog, 'SETUJUI');
                  }
                },
                child: const Text('Setujui'),
              ),
          ],
        ),
      );
      if (action == null) return;
      await widget.api.send(
        '/kesiswaan-mobile/proposals/${item['id']}/decision',
        body: {
          'keputusan': action,
          'alasan': reason.trim(),
          'arahan': instruction.trim(),
        },
      );
      await _load();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(e.toString())));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_busy) {
      return const SchoolLoading();
    }
    if (_error != null) {
      return SchoolEmpty('Usulan belum dapat dimuat.', onRetry: _load);
    }
    if (_items.isEmpty) {
      return const SchoolEmpty('Belum ada usulan tindak lanjut.');
    }
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView.builder(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
        itemCount: _items.length,
        itemBuilder: (context, index) {
          final item = Map<String, dynamic>.from(_items[index] as Map);
          final student =
              item['penanganan_siswa']?['siswa']?['nama'] ??
              item['laporan_pelanggaran']?['siswa']?['nama'] ??
              '-';
          return KesiswaanRecordCard(
            title: '$student · ${item['jenis'] ?? '-'}',
            subtitle: '${item['ringkasan_diizinkan'] ?? '-'}',
            icon: Icons.assignment_outlined,
            status: item['status_usulan'],
            onTap: () => _decide(item),
          );
        },
      ),
    );
  }
}
