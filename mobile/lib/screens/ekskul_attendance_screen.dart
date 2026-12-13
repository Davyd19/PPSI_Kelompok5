import 'package:flutter/material.dart';
import '../network/auth_api.dart';
import '../theme.dart';
import '../widgets/shared.dart';
import '../widgets/school_ui.dart';
import '../widgets/ekskul_ui.dart';

String _s(dynamic value) => value?.toString() ?? '';
List<Map<String, dynamic>> _list(dynamic value) =>
    List<Map<String, dynamic>>.from(
      (value as List).map((e) => Map<String, dynamic>.from(e as Map)),
    );

class EkskulAttendanceScreen extends StatefulWidget {
  const EkskulAttendanceScreen({
    super.key,
    required this.api,
    required this.meetingId,
    this.delegated = false,
  });
  final AuthApi api;
  final String meetingId;
  final bool delegated;
  @override
  State<EkskulAttendanceScreen> createState() => EkskulAttendanceScreenState();
}

class EkskulAttendanceScreenState extends State<EkskulAttendanceScreen> {
  static const statuses = ['HADIR', 'IZIN', 'SAKIT', 'ALFA'];
  static const _statusColor = {
    'HADIR': cGreen,
    'IZIN': cAmber,
    'SAKIT': cHeather,
    'ALFA': cBrick,
  };
  final _changes = <String, String>{};
  String _query = '';
  bool _saving = false;
  bool _denied = false;
  String _reason = '';

  Future<void> _save(List<Map<String, dynamic>> members, bool canCreate) async {
    if (_saving) return;
    final pending = members.where((m) {
      final key = _s(m['id_keanggotaan']);
      return _changes.containsKey(key) &&
              _changes[key] != m['status_kehadiran'] ||
          canCreate && m['status_kehadiran'] == null;
    }).toList();
    if (pending.isEmpty) return;
    final corrections = pending.any((m) => m['status_kehadiran'] != null);
    final counts = {
      for (final status in statuses)
        status: pending
            .where(
              (m) => (_changes[_s(m['id_keanggotaan'])] ?? 'HADIR') == status,
            )
            .length,
    };
    var draftReason = _reason;
    final reason = await showDialog<String>(
      context: context,
      builder: (dialog) => StatefulBuilder(
        builder: (dialog, setDialogState) => AlertDialog(
          title: const Text('Periksa presensi ekskul'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  '${pending.length} anggota akan disimpan. Anggota di luar hasil pencarian tetap termasuk.',
                ),
                const SizedBox(height: 8),
                for (final entry in counts.entries)
                  Text('${entry.key}: ${entry.value}'),
                const SizedBox(height: 12),
                TextFormField(
                  initialValue: _reason,
                  onChanged: (value) =>
                      setDialogState(() => draftReason = value),
                  maxLength: 5000,
                  decoration: InputDecoration(
                    labelText: corrections
                        ? 'Alasan koreksi *'
                        : 'Keterangan (opsional)',
                  ),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(dialog),
              child: const Text('Periksa lagi'),
            ),
            FilledButton(
              onPressed: corrections && draftReason.trim().isEmpty
                  ? null
                  : () => Navigator.pop(dialog, draftReason.trim()),
              child: const Text('Simpan'),
            ),
          ],
        ),
      ),
    );
    if (reason == null || !mounted) {
      return;
    }
    _reason = reason;
    setState(() => _saving = true);
    final ok = await runEkskulAction(
      context,
      () =>
          (widget.delegated
          ? widget.api.ekskulTasksSend
          : widget.api.pembinaSend)(
            '/pertemuan/${widget.meetingId}/presensi',
            method: 'PUT',
            body: {
              'presensi': [
                for (final m in pending)
                  {
                    'id_keanggotaan': int.parse(_s(m['id_keanggotaan'])),
                    'status_kehadiran':
                        _changes[_s(m['id_keanggotaan'])] ?? 'HADIR',
                    'keterangan': _reason,
                  },
              ],
            },
          ),
      ok: 'Presensi disimpan.',
      onDenied: widget.delegated
          ? () {
              if (mounted) setState(() => _denied = true);
            }
          : null,
    );
    if (!mounted) return;
    setState(() => _saving = false);
    if (ok) Navigator.pop(context);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Presensi Anggota')),
    body: EkskulAsync(
      load: () => (widget.delegated
          ? widget.api.ekskulTasksGet('/pertemuan/${widget.meetingId}')
          : widget.api.pembinaGet('/pertemuan/${widget.meetingId}/presensi')),
      builder: (context, raw, reload) {
        final data = raw as Map;
        final members = _list(data['anggota']);
        final visible = members
            .where(
              (m) => '${m['nama']} ${m['nisn'] ?? ''}'.toLowerCase().contains(
                _query.toLowerCase(),
              ),
            )
            .toList();
        final contextActive = data['konteks_aktif'] != false;
        final writable =
            !_denied &&
            (!widget.delegated ||
                (data['pertemuan'] as Map)['status_presensi'] == 'DIBUKA');
        final canCreate =
            writable &&
            contextActive &&
            (data['pertemuan'] as Map)['status_presensi'] == 'DIBUKA';
        final pendingCount = members
            .where(
              (m) =>
                  _changes.containsKey(_s(m['id_keanggotaan'])) &&
                      _changes[_s(m['id_keanggotaan'])] !=
                          m['status_kehadiran'] ||
                  canCreate && m['status_kehadiran'] == null,
            )
            .length;
        if (_denied) {
          return const SchoolEmpty(
            'Kewenangan sudah berakhir. Kembali ke daftar tugas.',
          );
        }
        return ListView(
          padding: const EdgeInsets.all(16),
          children: [
            const Text(
              'Presensi dicatat manual oleh guru atau anggota yang ditugaskan. Menutup sesi tidak mengubah Belum Diisi menjadi Alfa. Koreksi setelah ditutup hanya oleh guru.',
              style: TextStyle(fontSize: 11, color: muted),
            ),
            if (!contextActive)
              const Padding(
                padding: EdgeInsets.only(top: 12),
                child: Text(
                  'Ekskul/periode nonaktif. Hanya catatan yang sudah ada yang dapat dikoreksi, dengan alasan.',
                ),
              ),
            TextField(
              decoration: const InputDecoration(
                prefixIcon: Icon(Icons.search),
                labelText: 'Cari nama atau NISN anggota',
              ),
              onChanged: (value) => setState(() => _query = value.trim()),
            ),
            if (visible.isEmpty)
              const SchoolEmpty('Tidak ada anggota yang cocok.'),
            if (writable && visible.isNotEmpty)
              TextButton.icon(
                onPressed: () => setState(() {
                  for (final m in visible) {
                    if (m['status_kehadiran'] != null || canCreate) {
                      _changes[_s(m['id_keanggotaan'])] = 'HADIR';
                    }
                  }
                }),
                icon: const Icon(Icons.done_all),
                label: const Text('Tandai hasil pencarian Hadir'),
              ),
            for (final m in visible)
              Padding(
                padding: const EdgeInsets.only(top: 10),
                child: AppPanel(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        _s(m['nama']),
                        style: const TextStyle(
                          color: navy,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      Wrap(
                        spacing: 8,
                        children: [
                          for (final s in statuses)
                            ChoiceChip(
                              label: Text(s),
                              // Warna tiap status berbeda agar pilihan mudah dibaca sekilas.
                              selectedColor: _statusColor[s]!.$2,
                              checkmarkColor: _statusColor[s]!.$1,
                              labelStyle: TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w700,
                                color:
                                    (_changes[_s(m['id_keanggotaan'])] ??
                                            m['status_kehadiran'] ??
                                            (canCreate ? 'HADIR' : null)) ==
                                        s
                                    ? _statusColor[s]!.$1
                                    : navy,
                              ),
                              selected:
                                  (_changes[_s(m['id_keanggotaan'])] ??
                                      m['status_kehadiran'] ??
                                      (canCreate ? 'HADIR' : null)) ==
                                  s,
                              onSelected:
                                  !writable ||
                                      (!contextActive &&
                                          m['status_kehadiran'] == null)
                                  ? null
                                  : (_) => setState(
                                      () =>
                                          _changes[_s(m['id_keanggotaan'])] = s,
                                    ),
                            ),
                        ],
                      ),
                    ],
                  ),
                ),
              ),
            const SizedBox(height: 16),
            FilledButton(
              onPressed: !writable || pendingCount == 0 || _saving
                  ? null
                  : () => _save(members, canCreate),
              child: Text(
                _saving ? 'Menyimpan…' : 'Simpan Presensi ($pendingCount)',
              ),
            ),
          ],
        );
      },
    ),
  );
}
