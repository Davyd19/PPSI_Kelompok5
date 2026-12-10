import 'package:flutter/material.dart';
import '../../network/auth_api.dart';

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
  void initState() { super.initState(); _load(); }

  Future<void> _load() async {
    setState(() { _busy = true; _error = null; });
    try {
      final response = await widget.api.send('/kesiswaan-mobile/proposals');
      if (mounted) { setState(() => _items = List<dynamic>.from(response as List)); }
    } catch (e) {
      if (mounted) { setState(() => _error = e.toString()); }
    } finally {
      if (mounted) { setState(() => _busy = false); }
    }
  }

  Future<void> _decide(Map<String, dynamic> item) async {
    var reason = '';
    var instruction = '';
    try {
      final action = await showDialog<String>(context: context, builder: (dialog) => AlertDialog(
        title: Text('Usulan #${item['id']}'),
        content: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('Jenis: ${item['jenis'] ?? '-'}'),
            Text('Siswa: ${item['penanganan_siswa']?['siswa']?['nama'] ?? item['laporan_pelanggaran']?['siswa']?['nama'] ?? '-'}'),
            const SizedBox(height: 8),
            Text('${item['ringkasan_diizinkan'] ?? item['penanganan_siswa']?['ringkasan_diizinkan'] ?? '-'}'),
            TextField(onChanged: (value) => reason = value, maxLines: 2, maxLength: 20000,
              decoration: const InputDecoration(labelText: 'Alasan keputusan *')),
            TextField(onChanged: (value) => instruction = value, maxLines: 2, maxLength: 20000,
              decoration: const InputDecoration(labelText: 'Arahan tindak lanjut *')),
          ])),
        actions: [
          TextButton(onPressed: () => Navigator.pop(dialog), child: const Text('Batal')),
          TextButton(onPressed: () {
            if (reason.trim().isNotEmpty && instruction.trim().isNotEmpty) {
              Navigator.pop(dialog, 'MINTA_REVISI');
            }
          }, child: const Text('Minta revisi')),
          TextButton(onPressed: () {
            if (reason.trim().isNotEmpty && instruction.trim().isNotEmpty) {
              Navigator.pop(dialog, 'TOLAK');
            }
          }, child: const Text('Tolak')),
          FilledButton(onPressed: () {
            if (reason.trim().isNotEmpty && instruction.trim().isNotEmpty) {
              Navigator.pop(dialog, 'SETUJUI');
            }
          }, child: const Text('Setujui')),
        ],
      ));
      if (action == null) return;
      await widget.api.send('/kesiswaan-mobile/proposals/${item['id']}/decision', body: {
        'keputusan': action, 'alasan': reason.trim(),
        'arahan': instruction.trim(),
      });
      await _load();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_busy) { return const Center(child: CircularProgressIndicator()); }
    if (_error != null) { return Center(child: Column(mainAxisSize: MainAxisSize.min,
      children: [Text(_error!, textAlign: TextAlign.center), TextButton(onPressed: _load, child: const Text('Coba lagi'))])); }
    if (_items.isEmpty) { return const Center(child: Text('Belum ada usulan tindak lanjut.')); }
    return RefreshIndicator(onRefresh: _load, child: ListView.builder(
      itemCount: _items.length, itemBuilder: (context, index) {
        final item = Map<String, dynamic>.from(_items[index] as Map);
        final student = item['penanganan_siswa']?['siswa']?['nama'] ??
          item['laporan_pelanggaran']?['siswa']?['nama'] ?? '-';
        return Card(child: ListTile(title: Text('$student · ${item['jenis'] ?? '-'}'),
          subtitle: Text('${item['status_usulan'] ?? '-'}\n${item['ringkasan_diizinkan'] ?? '-'}'),
          isThreeLine: true,
          trailing: item['status_usulan'] == 'MENUNGGU' ? const Icon(Icons.chevron_right) : null,
          onTap: item['status_usulan'] == 'MENUNGGU' ? () => _decide(item) : null));
      }));
  }
}
