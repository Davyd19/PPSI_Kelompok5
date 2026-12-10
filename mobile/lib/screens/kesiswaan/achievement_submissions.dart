import 'dart:typed_data';
import 'package:flutter/material.dart';
import '../../network/auth_api.dart';

class KesiswaanAchievementSubmissions extends StatefulWidget {
  const KesiswaanAchievementSubmissions({super.key, required this.api});
  final AuthApi api;
  @override
  State<KesiswaanAchievementSubmissions> createState() => _KesiswaanAchievementSubmissionsState();
}

class _KesiswaanAchievementSubmissionsState extends State<KesiswaanAchievementSubmissions> {
  List<dynamic> _items = [];
  bool _busy = false;
  String? _error;
  @override
  void initState() { super.initState(); _load(); }
  Future<void> _load() async {
    setState(() { _busy = true; _error = null; });
    try {
      final data = await widget.api.send('/kesiswaan-mobile/achievement-submissions');
      if (mounted) setState(() => _items = List<dynamic>.from(data as List));
    } catch (e) { if (mounted) setState(() => _error = e.toString()); }
    finally { if (mounted) setState(() => _busy = false); }
  }
  Future<void> _detail(int id) async {
    try {
      final item = Map<String,dynamic>.from(await widget.api.send(
        '/kesiswaan-mobile/achievement-submissions/$id') as Map);
      Uint8List? proof;
      if (item['has_attachment'] == true &&
          ['image/jpeg','image/png'].contains(item['jenis_berkas'])) {
        proof = await widget.api.downloadBytes(
          '/kesiswaan-mobile/achievement-submissions/$id/attachment');
      }
      if (!mounted) return;
      var note = '';
      final decision = await showDialog<String>(context: context, builder: (dialog) => AlertDialog(
          title: Text('${item['judul'] ?? 'Pengajuan prestasi'}'),
          content: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('Siswa: ${item['siswa']?['nama'] ?? '-'}'),
              Text('Tanggal: ${item['tanggal'] ?? '-'}'),
              Text('Tingkat: ${item['tingkat_prestasi'] ?? '-'}'),
              Text('Hasil: ${item['hasil_prestasi'] ?? '-'}'),
              Text('Status: ${item['status'] ?? '-'}'),
              if ((item['deskripsi'] ?? '').toString().isNotEmpty) ...[
                Text('${item['deskripsi']}'),
              ],
              if (proof != null) ...[
                const SizedBox(height: 12),
                Image.memory(proof, fit: BoxFit.contain, semanticLabel: 'Bukti prestasi siswa'),
              ],
              if (item['status'] == 'MENUNGGU') ...[
                const SizedBox(height: 12),
                TextField(onChanged: (value) => note = value, maxLines: 3, maxLength: 1000,
                  decoration: const InputDecoration(labelText: 'Catatan keputusan')),
              ],
            ])),
          actions: [
            TextButton(onPressed: () => Navigator.pop(dialog), child: const Text('Tutup')),
            if (item['status'] == 'MENUNGGU' && proof != null) ...[
              TextButton(onPressed: () { if (note.trim().isNotEmpty) Navigator.pop(dialog,'TOLAK'); },
                child: const Text('Tolak')),
              FilledButton(onPressed: () => Navigator.pop(dialog,'TERIMA'), child: const Text('Terima')),
            ],
          ],
        ));
      if (decision == null) return;
      await widget.api.send('/kesiswaan-mobile/achievement-submissions/$id/decision',
        body: {'keputusan': decision, 'catatan': note.trim()});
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
    if (_items.isEmpty) { return const Center(child: Text('Belum ada pengajuan prestasi.')); }
    return RefreshIndicator(onRefresh: _load, child: ListView.builder(itemCount: _items.length,
      itemBuilder: (context,index) {
        final item = Map<String,dynamic>.from(_items[index] as Map);
        return Card(child: ListTile(title: Text('${item['judul'] ?? '-'}'),
          subtitle: Text('${item['siswa']?['nama'] ?? '-'} • ${item['status'] ?? '-'}'),
          trailing: const Icon(Icons.chevron_right), onTap: () => _detail(item['id'] as int)));
      }));
  }
}
