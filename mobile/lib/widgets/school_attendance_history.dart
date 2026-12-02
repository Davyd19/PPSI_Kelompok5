import 'package:flutter/material.dart';
import '../network/auth_api.dart';
import '../theme.dart';
import 'school_ui.dart';
import 'shared.dart';
import 'attendance_widgets.dart';
import 'zuhur_declaration.dart';

class SchoolAttendanceHistory extends StatefulWidget {
  const SchoolAttendanceHistory({
    super.key,
    this.api,
    this.childId,
    this.parent = false,
  });
  final AuthApi? api;
  final int? childId;
  final bool parent;
  @override
  State<SchoolAttendanceHistory> createState() =>
      _SchoolAttendanceHistoryState();
}

class _SchoolAttendanceHistoryState extends State<SchoolAttendanceHistory> {
  late int _year = DateTime.now().year, _month = DateTime.now().month;
  late int? _child = widget.childId;
  String _jenis = 'ALL';
  int? _day;
  int _ticket = 0;
  bool _loading = true;
  String? _error;
  Map<String, dynamic> _data = {};
  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final ticket = ++_ticket;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final data = widget.api == null
          ? <String, dynamic>{}
          : widget.parent
          ? await widget.api!.parentAttendance(
              childId: _child,
              year: _year,
              month: _month,
              jenis: _jenis == 'ALL' ? null : _jenis,
            )
          : await widget.api!.studentAttendanceHistory(
              year: _year,
              month: _month,
            );
      if (!mounted || ticket != _ticket) return;
      setState(() {
        _data = data;
        _child = (data['child']?['id'] as num?)?.toInt() ?? _child;
        _day ??=
            (_year == DateTime.now().year && _month == DateTime.now().month)
            ? DateTime.now().day
            : 1;
      });
    } catch (e) {
      if (mounted && ticket == _ticket) setState(() => _error = e.toString());
    } finally {
      if (mounted && ticket == _ticket) setState(() => _loading = false);
    }
  }

  void _changeMonth(int delta) {
    final date = DateTime(_year, _month + delta);
    setState(() {
      _year = date.year;
      _month = date.month;
      _day = null;
    });
    _load();
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const SchoolLoading();
    if (_error != null) return LoadErrorView(message: _error!, onRetry: _load);
    final records = ((_data['calendar_records'] as List?) ?? [])
        .map((e) => Map<String, dynamic>.from(e as Map))
        .where((r) => _jenis == 'ALL' || r['jenis_sesi'] == _jenis)
        .toList();
    final selected = records.where((r) => r['day'] == _day).toList();
    final children = ((_data['children'] as List?) ?? [])
        .map((e) => Map<String, dynamic>.from(e as Map))
        .toList();
    final profile = (_data[widget.parent ? 'child' : 'student'] as Map?) ?? {};
    final days = DateTime(_year, _month + 1, 0).day,
        offset = DateTime(_year, _month, 1).weekday - 1;
    final stats = (_data['stats'] as Map?) ?? {};
    return Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 620),
        child: RefreshIndicator(
          onRefresh: _load,
          child: ListView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.all(16),
            children: [
              if (widget.parent && children.isNotEmpty) ...[
                DropdownButtonFormField<int>(
                  key: ValueKey(_child),
                  initialValue: _child,
                  decoration: const InputDecoration(labelText: 'Pilih anak'),
                  isExpanded: true,
                  items: children
                      .map(
                        (c) => DropdownMenuItem(
                          value: (c['id'] as num).toInt(),
                          child: Text(c['name'].toString()),
                        ),
                      )
                      .toList(),
                  onChanged: (value) {
                    if (value == null || value == _child) return;
                    setState(() {
                      _child = value;
                      _day = null;
                      _data = {};
                    });
                    _load();
                  },
                ),
                const SizedBox(height: 16),
              ],
              SchoolCard(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      (profile['name'] ??
                              (widget.parent
                                  ? 'Rekap anak'
                                  : 'Riwayat Presensi'))
                          .toString(),
                      style: const TextStyle(
                        fontSize: 19,
                        fontWeight: FontWeight.w700,
                        color: navy,
                      ),
                    ),
                    if (profile['classroom'] != null)
                      Text(profile['classroom'].toString()),
                    const SizedBox(height: 8),
                    const Text(
                      'Presensi Masuk dan Salat Zuhur dicatat terpisah.',
                    ),
                  ],
                ),
              ),
              if (_data['zuhur_notice'] != null)
                Padding(
                  padding: const EdgeInsets.only(top: 12),
                  child: Text(_data['zuhur_notice'].toString()),
                ),
              const SizedBox(height: 16),
              if (!widget.parent && widget.api != null)
                ZuhurDeclaration(api: widget.api!, onRecorded: _load),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  for (final option in [
                    ('ALL', 'Semua sesi'),
                    ('PAGI', 'Masuk'),
                    ('ZUHUR', 'Salat Zuhur'),
                  ])
                    ChoiceChip(
                      label: Text(option.$2),
                      selected: _jenis == option.$1,
                      onSelected: (_) {
                        setState(() => _jenis = option.$1);
                        if (widget.parent) _load();
                      },
                    ),
                ],
              ),
              const SizedBox(height: 16),
              SchoolCard(
                child: Column(
                  children: [
                    Row(
                      children: [
                        IconButton(
                          tooltip: 'Bulan sebelumnya',
                          onPressed: () => _changeMonth(-1),
                          icon: const Icon(Icons.chevron_left),
                        ),
                        Expanded(
                          child: Text(
                            _data['month_name']?.toString() ?? '$_month/$_year',
                            textAlign: TextAlign.center,
                            style: const TextStyle(fontWeight: FontWeight.w700),
                          ),
                        ),
                        IconButton(
                          tooltip: 'Bulan berikutnya',
                          onPressed:
                              DateTime(_year, _month).isBefore(
                                DateTime(
                                  DateTime.now().year,
                                  DateTime.now().month,
                                ),
                              )
                              ? () => _changeMonth(1)
                              : null,
                          icon: const Icon(Icons.chevron_right),
                        ),
                      ],
                    ),
                    Row(
                      children: [
                        for (final day in [
                          'Sen',
                          'Sel',
                          'Rab',
                          'Kam',
                          'Jum',
                          'Sab',
                          'Min',
                        ])
                          Expanded(
                            child: Text(
                              day,
                              textAlign: TextAlign.center,
                              style: const TextStyle(
                                fontSize: 11,
                                color: muted,
                              ),
                            ),
                          ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    GridView.builder(
                      shrinkWrap: true,
                      physics: const NeverScrollableScrollPhysics(),
                      gridDelegate:
                          const SliverGridDelegateWithFixedCrossAxisCount(
                            crossAxisCount: 7,
                            mainAxisExtent: 65,
                            crossAxisSpacing: 3,
                            mainAxisSpacing: 3,
                          ),
                      itemCount: days + offset,
                      itemBuilder: (context, index) {
                        if (index < offset) return const SizedBox.shrink();
                        final day = index - offset + 1;
                        final rows = records
                            .where((r) => r['day'] == day)
                            .toList();
                        return Material(
                          color: _day == day
                              ? const Color(0xFFE0EEF2)
                              : Colors.transparent,
                          borderRadius: BorderRadius.circular(10),
                          child: InkWell(
                            borderRadius: BorderRadius.circular(10),
                            onTap: () => setState(() => _day = day),
                            child: Column(
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                Text(
                                  '$day',
                                  style: const TextStyle(color: navy),
                                ),
                                const SizedBox(height: 5),
                                Wrap(
                                  spacing: 3,
                                  runSpacing: 3,
                                  alignment: WrapAlignment.center,
                                  children: [
                                    for (final r in rows)
                                      Tooltip(
                                        message:
                                            '${r['jenis_label']}: ${r['status_label']}',
                                        child: Container(
                                          width: 8,
                                          height: 8,
                                          decoration: BoxDecoration(
                                            color:
                                                attendanceStatusColors[r['status']] ??
                                                muted,
                                            shape: r['jenis_sesi'] == 'ZUHUR'
                                                ? BoxShape.rectangle
                                                : BoxShape.circle,
                                          ),
                                        ),
                                      ),
                                  ],
                                ),
                              ],
                            ),
                          ),
                        );
                      },
                    ),
                    const SizedBox(height: 12),
                    const Text(
                      'Titik: Masuk · Kotak: Zuhur. Pilih tanggal untuk rincian.',
                      style: TextStyle(fontSize: 12, color: muted),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),
              SchoolSectionTitle(
                'Rincian kehadiran · ${_day ?? "—"}/$_month/$_year',
                icon: Icons.event_note_outlined,
              ),
              if (selected.isEmpty)
                const SchoolCard(
                  child: Text('Belum ada sesi untuk tanggal atau filter ini.'),
                ),
              for (final row in selected)
                Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: SchoolCard(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          (row['jenis_label'] ?? 'Presensi').toString(),
                          style: const TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.w700,
                            color: navy,
                          ),
                        ),
                        const SizedBox(height: 8),
                        AttendanceStatusBadge(
                          (row['status'] ?? 'BELUM_DIISI').toString(),
                        ),
                        const SizedBox(height: 8),
                        Text('Waktu tercatat: ${row['check_in_time'] ?? "—"}'),
                        Text(
                          (row['verification_method'] ?? '').toString(),
                          style: const TextStyle(color: muted),
                        ),
                        if (row['keterangan'] != null)
                          Text(row['keterangan'].toString()),
                      ],
                    ),
                  ),
                ),
              const SizedBox(height: 8),
              SchoolSectionTitle('Ringkasan bulan ini', icon: Icons.bar_chart),
              SchoolCard(
                child: Wrap(
                  spacing: 20,
                  runSpacing: 12,
                  children: [
                    for (final item in [
                      ('hadir', 'Hadir'),
                      ('izin', 'Izin'),
                      ('sakit', 'Sakit'),
                      ('alfa', 'Alfa'),
                      ('berhalangan', 'Berhalangan'),
                      ('tidak_salat', 'Tidak Salat'),
                      ('belum_diisi', 'Belum Diisi'),
                    ])
                      Text('${item.$2}: ${stats[item.$1] ?? 0}'),
                    Text(
                      'Persentase Kehadiran: ${stats['rate_percentage'] ?? 0}%',
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 24),
            ],
          ),
        ),
      ),
    );
  }
}
