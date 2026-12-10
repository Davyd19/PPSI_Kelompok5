import 'package:flutter/material.dart';
import '../../network/auth_api.dart';
import '../profile_view.dart';
import 'report_form.dart';
import 'achievement_submissions.dart';
import 'proposals.dart';

/// Ruang kerja Kesiswaan di ponsel. Presensi sengaja tidak ada di menu ini.
class KesiswaanWorkspace extends StatefulWidget {
  const KesiswaanWorkspace({super.key, required this.api, required this.profile,
    required this.onLogout, this.embedded = false});
  final AuthApi api;
  final AccountProfile profile;
  final Future<void> Function() onLogout;
  final bool embedded;
  @override
  State<KesiswaanWorkspace> createState() => _KesiswaanWorkspaceState();
}

class _KesiswaanWorkspaceState extends State<KesiswaanWorkspace> {
  int _tab = 0;
  bool _busy = false;
  bool _submissions = true;
  bool _reports = true;
  String? _error;
  List<dynamic> _items = [];
  static const _labels = ['Pelanggaran', 'Prestasi', 'Ekskul Binaan', 'Profil'];
  static const _icons = [Icons.report_outlined, Icons.emoji_events_outlined,
    Icons.groups_outlined, Icons.person_outline];

  @override
  void initState() { super.initState(); _load(); }

  Future<void> _load() async {
    if (_tab == 3 || _tab == 1 && _submissions) return;
    setState(() { _busy = true; _error = null; });
    try {
      final path = switch (_tab) {
        0 => '/kesiswaan-mobile/reports',
        1 => '/kesiswaan-mobile/achievements',
        _ => '/kesiswaan-mobile/clubs',
      };
      final response = await widget.api.send(path);
      if (mounted) setState(() => _items = response is List ? response : <dynamic>[]);
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _select(int tab) {
    setState(() { _tab = tab; _items = []; _error = null; });
    _load();
  }

  Future<void> _review(Map<String, dynamic> report) async {
    final id = report['id'];
    if (id == null) return;
    var note = '';
    String? status;
    try {
      status = await showDialog<String>(context: context, builder: (dialog) =>
        AlertDialog(
          title: Text('Laporan #$id'),
          content: SingleChildScrollView(child: Column(
            mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Siswa: ${report['siswa'] ?? '-'}'),
              Text('Kategori: ${report['kategori'] ?? '-'}'),
              Text('Pelapor: ${report['pelapor'] ?? '-'}'),
              const SizedBox(height: 12),
              Text('${report['uraian'] ?? ''}'),
              const SizedBox(height: 12),
              TextField(onChanged: (value) => note = value, maxLines: 3, maxLength: 2000,
                decoration: const InputDecoration(labelText: 'Catatan keputusan *')),
            ],
          )),
          actions: [
            TextButton(onPressed: () => Navigator.pop(dialog), child: const Text('Batal')),
            TextButton(onPressed: () { if (note.trim().isNotEmpty) Navigator.pop(dialog, 'DITOLAK'); },
              child: const Text('Tolak')),
            FilledButton(onPressed: () { if (note.trim().isNotEmpty) Navigator.pop(dialog, 'TERVERIFIKASI'); },
              child: const Text('Verifikasi')),
          ],
        ));
      if (status == null) return;
      await widget.api.send('/kesiswaan-mobile/reports/$id/verify',
        body: {'status_verifikasi': status, 'catatan': note.trim()});
      await _load();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
      }
    }
  }
  Future<void> _create() async {
    final saved = await Navigator.of(context).push<bool>(MaterialPageRoute(
      builder: (_) => KesiswaanReportForm(api: widget.api)));
    if (saved == true) _load();
  }

  Widget _list() {
    if (_busy) { return const Center(child: CircularProgressIndicator()); }
    if (_error != null) { return Center(child: Column(mainAxisSize: MainAxisSize.min,
      children: [Text(_error!, textAlign: TextAlign.center), TextButton(onPressed: _load, child: const Text('Coba lagi'))])); }
    if (_items.isEmpty) { return Center(child: Text('Belum ada data ${_labels[_tab].toLowerCase()}.')); }
    return RefreshIndicator(onRefresh: _load, child: ListView.builder(
      itemCount: _items.length, itemBuilder: (context, index) {
        final item = Map<String, dynamic>.from(_items[index] as Map);
        final title = switch (_tab) {
          0 => '${item['siswa'] ?? '-'} • ${item['kategori'] ?? '-'}',
          1 => '${item['judul'] ?? '-'}',
          _ => '${item['nama'] ?? '-'}',
        };
        final detail = switch (_tab) {
          0 => '${item['status_verifikasi'] ?? '-'} • ${item['waktu_kejadian'] ?? ''}',
          1 => '${item['tingkat_prestasi'] ?? '-'} • ${item['tanggal'] ?? ''}',
          _ => '${item['tahun_ajaran'] ?? '-'} • ${item['jumlah_anggota'] ?? 0} anggota',
        };
        return Card(child: ListTile(title: Text(title), subtitle: Text(detail),
          trailing: _tab == 0 && item['status_verifikasi'] == 'MENUNGGU'
            ? const Icon(Icons.chevron_right) : null,
          onTap: _tab == 0 && item['status_verifikasi'] == 'MENUNGGU'
            ? () => _review(item) : null));
      },
    ));
  }

  Widget _achievements() => Column(children: [
    Padding(padding: const EdgeInsets.all(12), child: SegmentedButton<bool>(
      segments: const [ButtonSegment(value: true, label: Text('Pengajuan')),
        ButtonSegment(value: false, label: Text('Prestasi resmi'))],
      selected: {_submissions}, onSelectionChanged: (selected) {
        setState(() { _submissions = selected.first; _items = []; });
        if (!_submissions) _load();
      })),
    Expanded(child: _submissions
      ? KesiswaanAchievementSubmissions(api: widget.api) : _list()),
  ]);

  Widget _discipline() => Column(children: [
    Padding(padding: const EdgeInsets.all(12), child: SegmentedButton<bool>(
      segments: const [ButtonSegment(value: true, label: Text('Laporan')),
        ButtonSegment(value: false, label: Text('Usulan tindak lanjut'))],
      selected: {_reports}, onSelectionChanged: (selected) {
        setState(() { _reports = selected.first; _items = []; });
        if (_reports) _load();
      })),
    Expanded(child: _reports ? _list() : KesiswaanProposals(api: widget.api)),
  ]);

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: widget.embedded ? null : AppBar(title: const Text('Kesiswaan')),
    body: _tab == 3 ? ProfileView(api: widget.api, profile: widget.profile,
      busy: _busy, onLogout: () { widget.onLogout(); })
      : _tab == 0 ? _discipline() : _tab == 1 ? _achievements() : _list(),
    floatingActionButton: _tab == 0 && _reports ? FloatingActionButton.extended(
      onPressed: _create, icon: const Icon(Icons.add), label: const Text('Catat laporan')) : null,
    bottomNavigationBar: NavigationBar(selectedIndex: _tab,
      onDestinationSelected: _select,
      destinations: [for (var i = 0; i < _labels.length; i++)
        NavigationDestination(icon: Icon(_icons[i]), label: _labels[i])]),
  );
}
