import 'dart:async';
import 'package:flutter/material.dart';
import '../network/school_attendance_api.dart';
import 'school_ui.dart';
import 'attendance_widgets.dart';

class AttendanceActivity extends StatefulWidget {
  const AttendanceActivity({
    super.key,
    required this.api,
    required this.session,
    required this.onParticipantsChanged,
    this.canRefresh = false,
  });
  final SchoolAttendanceApi api;
  final SchoolSession session;
  final Future<void> Function() onParticipantsChanged;
  final bool canRefresh;
  @override
  State<AttendanceActivity> createState() => _AttendanceActivityState();
}

class _AttendanceActivityState extends State<AttendanceActivity>
    with WidgetsBindingObserver {
  Timer? _timer;
  bool _foreground = true, _loading = false, _busy = false;
  String? _error, _status;
  int _page = 1, _total = 0, _ticket = 0;
  int? _class;
  List<Map<String, dynamic>> _items = [];
  List<ClassroomOption> _classes = [];
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _load();
    _timer = Timer.periodic(const Duration(seconds: 10), (_) {
      if (!_loading &&
          TickerMode.of(context) &&
          _foreground &&
          (ModalRoute.of(context)?.isCurrent ?? true)) {
        _load();
      }
    });
    widget.api
        .classes(widget.session.id)
        .then((rows) {
          if (mounted) setState(() => _classes = rows);
        })
        .catchError((Object _) {});
  }

  @override
  void dispose() {
    _timer?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    _foreground = state == AppLifecycleState.resumed;
    if (_foreground) _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    final ticket = ++_ticket;
    try {
      final p = await widget.api.activity(
        widget.session.id,
        page: _page,
        classroom: _class,
        status: _status,
      );
      if (mounted && ticket == _ticket) {
        setState(() {
          _items = List<Map<String, dynamic>>.from(p['data'] ?? []);
          _total = (p['meta']?['total'] as num?)?.toInt() ?? 0;
          _error = null;
        });
      }
    } catch (e) {
      if (mounted && ticket == _ticket) setState(() => _error = e.toString());
    } finally {
      if (mounted && ticket == _ticket) setState(() => _loading = false);
    }
  }

  Future<void> _participants() async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      final p = await widget.api.refreshParticipants(widget.session.id);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            '${p['added']} peserta ditambahkan; total ${p['total']}.',
          ),
        ),
      );
      await widget.onParticipantsChanged();
      await _load();
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: 16),
    child: SchoolCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const SchoolSectionTitle('Aktivitas Presensi', icon: Icons.history),
          const Text(
            'Pencatatan terbaru, pernyataan dan koreksi. Diperbarui setiap 10 detik saat halaman aktif.',
          ),
          const SizedBox(height: 12),
          if (widget.session.type == 'ZUHUR')
            OutlinedButton.icon(
              onPressed: _busy || !widget.canRefresh ? null : _participants,
              icon: const Icon(Icons.group_add_outlined),
              label: Text(
                _busy ? 'Memperbarui…' : 'Perbarui peserta Zuhur',
                softWrap: true,
              ),
            ),
          Wrap(
            spacing: 12,
            runSpacing: 8,
            children: [
              SizedBox(
                width: 180,
                child: DropdownButton<int?>(
                  isExpanded: true,
                  hint: const Text('Semua kelas'),
                  value: _class,
                  items: [
                    const DropdownMenuItem<int?>(
                      value: null,
                      child: Text('Semua kelas'),
                    ),
                    for (final c in _classes)
                      DropdownMenuItem<int?>(value: c.id, child: Text(c.name)),
                  ],
                  onChanged: (value) {
                    setState(() {
                      _class = value;
                      _page = 1;
                    });
                    _load();
                  },
                ),
              ),
              SizedBox(
                width: 180,
                child: DropdownButton<String?>(
                  isExpanded: true,
                  hint: const Text('Semua status'),
                  value: _status,
                  items: [
                    const DropdownMenuItem<String?>(
                      value: null,
                      child: Text('Semua status'),
                    ),
                    for (final s in attendanceStatusLabels.entries.where(
                      (s) => s.key != 'BELUM_DIISI',
                    ))
                      DropdownMenuItem<String?>(
                        value: s.key,
                        child: Text(s.value),
                      ),
                  ],
                  onChanged: (value) {
                    setState(() {
                      _status = value;
                      _page = 1;
                    });
                    _load();
                  },
                ),
              ),
            ],
          ),
          if (_error != null) ...[
            Text(
              _items.isEmpty
                  ? _error!
                  : 'Pembaruan gagal. Daftar terakhir tetap ditampilkan.',
              style: const TextStyle(color: Colors.red),
            ),
            TextButton(onPressed: _load, child: const Text('Coba lagi')),
          ],
          if (_loading && _items.isEmpty)
            const Padding(
              padding: EdgeInsets.all(12),
              child: Text('Memuat aktivitas…'),
            ),
          if (!_loading && _items.isEmpty && _error == null)
            const Padding(
              padding: EdgeInsets.all(12),
              child: Text('Belum ada presensi yang tercatat.'),
            ),
          for (final row in _items)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 8),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    '${row['nama']} · ${row['kelas'] ?? "—"}',
                    style: const TextStyle(fontWeight: FontWeight.w700),
                  ),
                  const SizedBox(height: 4),
                  Wrap(
                    spacing: 8,
                    runSpacing: 4,
                    children: [
                      AttendanceStatusBadge(
                        row['status']?.toString() ?? 'BELUM_DIISI',
                      ),
                      Text(_time(row['waktu'])),
                    ],
                  ),
                  Text(_source(row['sumber']?.toString() ?? '')),
                ],
              ),
            ),
          Row(
            children: [
              IconButton(
                tooltip: 'Aktivitas sebelumnya',
                onPressed: _page > 1
                    ? () {
                        setState(() => _page--);
                        _load();
                      }
                    : null,
                icon: const Icon(Icons.chevron_left),
              ),
              Expanded(
                child: Text(
                  'Halaman $_page · $_total kejadian',
                  textAlign: TextAlign.center,
                ),
              ),
              IconButton(
                tooltip: 'Aktivitas berikutnya',
                onPressed: _page * 20 < _total
                    ? () {
                        setState(() => _page++);
                        _load();
                      }
                    : null,
                icon: const Icon(Icons.chevron_right),
              ),
            ],
          ),
        ],
      ),
    ),
  );
  String _time(dynamic value) {
    final d = DateTime.tryParse(
      value?.toString() ?? '',
    )?.toUtc().add(const Duration(hours: 7));
    return d == null
        ? '—'
        : '${d.hour.toString().padLeft(2, '0')}:${d.minute.toString().padLeft(2, '0')}:${d.second.toString().padLeft(2, '0')} WIB';
  }

  String _source(String value) =>
      {
        'PRESENSI_QR': 'Pindai QR siswa',
        'PERNYATAAN_BERHALANGAN': 'Pernyataan Berhalangan',
        'FINALISASI_ZUHUR': 'Otomatis saat QR berakhir',
        'UBAH_PRESENSI': 'Koreksi guru',
        'INPUT_MANUAL_PRESENSI': 'Input manual guru',
      }[value] ??
      value.replaceAll('_', ' ').toLowerCase();
}
