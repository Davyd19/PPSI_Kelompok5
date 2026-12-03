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
  bool _saving = false;
  bool _denied = false;
  String _reason = '';

  Future<void> _save() async {
    if (_changes.isEmpty || _saving) return;
    final reason = await showEkskulForm(
      context,
      'Simpan presensi',
      ['Keterangan / alasan koreksi'],
      initial: [_reason],
      action: 'Simpan',
    );
    if (reason == null || !mounted) return;
    _reason = reason.first;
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
                for (final e in _changes.entries)
                  {
                    'id_keanggotaan': int.parse(e.key),
                    'status_kehadiran': e.value,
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
        final contextActive = data['konteks_aktif'] != false;
        final writable =
            !_denied &&
            (!widget.delegated ||
                (data['pertemuan'] as Map)['status_presensi'] == 'DIBUKA');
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
            for (final m in members)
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
                                            m['status_kehadiran']) ==
                                        s
                                    ? _statusColor[s]!.$1
                                    : navy,
                              ),
                              selected:
                                  (_changes[_s(m['id_keanggotaan'])] ??
                                      m['status_kehadiran']) ==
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
              onPressed: !writable || _changes.isEmpty || _saving
                  ? null
                  : _save,
              child: Text(
                _saving ? 'Menyimpan…' : 'Simpan Presensi (${_changes.length})',
              ),
            ),
          ],
        );
      },
    ),
  );
}
