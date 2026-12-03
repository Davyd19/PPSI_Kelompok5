import 'ekskul_delegation_screen.dart';
import '../widgets/ekskul_ui.dart';
import 'ekskul_attendance_screen.dart';
import '../widgets/school_ui.dart';
import 'package:flutter/material.dart';

import '../network/auth_api.dart';
import '../theme.dart';
import '../widgets/shared.dart';

String _s(dynamic v) => v?.toString() ?? '';
List<Map<String, dynamic>> _list(dynamic v) => List<Map<String, dynamic>>.from(
  (v as List).map((e) => Map<String, dynamic>.from(e as Map)),
);
String _today() => DateTime.now().toIso8601String().substring(0, 10);
String _hm(dynamic v) => _s(v).length >= 5 ? _s(v).substring(0, 5) : _s(v);

class PembinaHome extends StatelessWidget {
  const PembinaHome({super.key, required this.api, required this.name});
  final AuthApi api;
  final String name;

  @override
  Widget build(BuildContext context) => EkskulAsync(
    load: () => api.pembinaGet('/kegiatan'),
    builder: (context, raw, reload) {
      final data = Map<String, dynamic>.from(raw as Map);
      final activities = _list(data['activities']);
      final today = _list(data['sessions_today']);
      activities.sort(
        (a, b) => _s(b['tahun_ajaran']).compareTo(_s(a['tahun_ajaran'])),
      );
      final clubs = <Map<String, dynamic>>[];
      final seen = <String>{};
      for (final row in activities) {
        if (seen.add(_s(row['id_ekskul'] ?? row['id']))) clubs.add(row);
      }
      final members = clubs.fold<int>(
        0,
        (a, e) => a + (int.tryParse(_s(e['anggota_aktif'])) ?? 0),
      );
      Future<void> open(Map<String, dynamic> activity) async {
        await Navigator.of(context).push(
          MaterialPageRoute<void>(
            builder: (_) => PembinaActivityScreen(
              api: api,
              activity: activity,
              periods: activities,
            ),
          ),
        );
        await reload();
      }

      return RefreshIndicator(
        onRefresh: reload,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            SchoolGreeting(
              name: name,
              first: (
                icon: Icons.groups_outlined,
                value: '${clubs.length} ekskul',
                label: 'Ekskul dibina',
              ),
              second: (
                icon: Icons.event_available_outlined,
                value: '${today.length} sesi',
                label: 'Hari ini',
              ),
            ),
            const SizedBox(height: 16),
            AppPanel(
              child: Row(
                children: [
                  Expanded(child: _Count('${clubs.length}', 'Ekskul Dibina')),
                  Expanded(child: _Count('$members', 'Anggota Aktif')),
                  Expanded(child: _Count('${today.length}', 'Sesi Hari Ini')),
                ],
              ),
            ),
            if (today.isNotEmpty) ...[
              const SizedBox(height: 16),
              Text(
                'Pertemuan Hari Ini',
                style: Theme.of(context).textTheme.titleMedium,
              ),
              for (final m in today)
                Padding(
                  padding: const EdgeInsets.only(top: 8),
                  child: AppPanel(
                    child: ListTile(
                      contentPadding: EdgeInsets.zero,
                      title: Text(_s(m['ekskul'])),
                      subtitle: Text(
                        '${_hm(m['jam_mulai'])}–${_hm(m['jam_selesai'])} · ${_s(m['lokasi'])}\nPresensi: ${_s(m['status_presensi'])}',
                      ),
                      trailing: const Icon(Icons.chevron_right),
                      onTap: () {
                        final a = activities.where(
                          (e) => e['id'] == m['id_periode_ekstrakurikuler'],
                        );
                        if (a.isNotEmpty) open(a.first);
                      },
                    ),
                  ),
                ),
            ],
            const SizedBox(height: 16),
            Text(
              'Ekstrakurikuler yang Dibina',
              style: Theme.of(context).textTheme.titleMedium,
            ),
            if (activities.isEmpty)
              const Padding(
                padding: EdgeInsets.only(top: 8),
                child: Text('Belum ada penugasan pembina yang aktif.'),
              ),
            for (final a in clubs)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: AppPanel(
                  child: ListTile(
                    contentPadding: EdgeInsets.zero,
                    leading: const Icon(
                      Icons.groups_outlined,
                      color: Color(0xFF226A75),
                    ),
                    title: Text(_s(a['nama'])),
                    subtitle: Text(
                      '${_s(a['anggota_aktif'])} anggota'
                      '${a['kapasitas'] == null ? '' : ' / ${_s(a['kapasitas'])}'}'
                      ' · ${_s(a['tahun_ajaran'])}',
                    ),
                    trailing:
                        (int.tryParse(_s(a['pendaftar_menunggu'])) ?? 0) > 0
                        ? Badge(label: Text(_s(a['pendaftar_menunggu'])))
                        : const Icon(Icons.chevron_right),
                    onTap: () => open(a),
                  ),
                ),
              ),
          ],
        ),
      );
    },
  );
}

class _Count extends StatelessWidget {
  const _Count(this.value, this.label);
  final String value, label;
  @override
  Widget build(BuildContext context) => Column(
    children: [
      Text(value, style: Theme.of(context).textTheme.titleLarge),
      Text(
        label,
        textAlign: TextAlign.center,
        style: const TextStyle(fontSize: 10),
      ),
    ],
  );
}

class PembinaActivityScreen extends StatefulWidget {
  const PembinaActivityScreen({
    super.key,
    required this.api,
    required this.activity,
    this.periods = const [],
  });
  final AuthApi api;
  final Map<String, dynamic> activity;
  final List<Map<String, dynamic>> periods;
  @override
  State<PembinaActivityScreen> createState() => _PembinaActivityScreenState();
}

class _PembinaActivityScreenState extends State<PembinaActivityScreen> {
  late Map<String, dynamic> _activity = Map<String, dynamic>.from(
    widget.activity,
  );
  Map<String, dynamic> get activity => _activity;
  List<Map<String, dynamic>> get periods => widget.periods;
  AuthApi get api => widget.api;
  @override
  Widget build(BuildContext context) {
    final id = _s(activity['id']);
    return DefaultTabController(
      length: 7,
      child: Scaffold(
        appBar: AppBar(
          title: Text(_s(activity['nama'])),
          actions: [
            if (periods
                    .where((p) => p['id_ekskul'] == activity['id_ekskul'])
                    .length >
                1)
              PopupMenuButton<Map<String, dynamic>>(
                tooltip: 'Tahun ajaran ekskul',
                icon: const Icon(Icons.date_range_outlined),
                onSelected: (p) {
                  Navigator.of(context).pushReplacement(
                    MaterialPageRoute<void>(
                      builder: (_) => PembinaActivityScreen(
                        api: api,
                        activity: p,
                        periods: periods,
                      ),
                    ),
                  );
                },
                itemBuilder: (_) => [
                  for (final p in periods.where(
                    (p) => p['id_ekskul'] == activity['id_ekskul'],
                  ))
                    PopupMenuItem(value: p, child: Text(_s(p['tahun_ajaran']))),
                ],
              ),
          ],
          bottom: const TabBar(
            isScrollable: true,
            tabs: [
              Tab(text: 'Informasi'),
              Tab(text: 'Pertemuan'),
              Tab(text: 'Pendaftaran'),
              Tab(text: 'Pengurus'),
              Tab(text: 'Anggota'),
              Tab(text: 'Rekap'),
              Tab(text: 'Prestasi'),
            ],
          ),
        ),
        body: TabBarView(
          children: [
            _ClubInformation(
              api: api,
              activity: activity,
              onChanged: (row) => setState(() => _activity = row),
            ),
            _Meetings(api: api, periodId: id),
            _Registrations(api: api, periodId: id, activity: activity),
            EkskulDelegationScreen(api: api, periodId: id, embedded: true),
            _Members(api: api, periodId: id),
            _Recap(api: api, periodId: id),
            _Achievements(api: api, periodId: id),
          ],
        ),
      ),
    );
  }
}

// ---- Pertemuan, sesi, dan presensi ----
class _Meetings extends StatelessWidget {
  const _Meetings({required this.api, required this.periodId});
  final AuthApi api;
  final String periodId;

  @override
  Widget build(BuildContext context) => EkskulAsync(
    load: () => api.pembinaGet('/kegiatan/$periodId/pertemuan'),
    builder: (context, raw, reload) {
      final rows = _list(raw);
      Future<void> run(Future<dynamic> Function() call, String ok) async {
        if (!await confirmEkskulAction(
          context,
          'Konfirmasi sesi presensi',
          ok.startsWith('Sesi ditutup')
              ? 'Tutup sesi? Data yang belum dicatat tetap Belum Diisi.'
              : 'Buka sesi untuk pencatatan presensi manual?',
        )) {
          return;
        }
        if (!context.mounted) return;
        if (await runEkskulAction(context, call, ok: ok)) await reload();
      }

      return Scaffold(
        floatingActionButton: FloatingActionButton.extended(
          icon: const Icon(Icons.add),
          label: const Text('Pertemuan'),
          onPressed: () async {
            final saved = await showEkskulForm(
              context,
              'Tambah pertemuan',
              [
                'Tanggal',
                'Jam mulai',
                'Jam selesai',
                'Lokasi',
                'Agenda (opsional)',
              ],
              initial: [_today(), '15:00', '16:30', '', ''],
              optional: {4},
              kinds: const {
                0: EkskulFieldKind.date,
                1: EkskulFieldKind.time,
                2: EkskulFieldKind.time,
              },
              onSave: (v) async {
                // Jam sudah dirapikan ke HH:MM sehingga bisa dibandingkan sebagai teks.
                if (v[2].compareTo(v[1]) <= 0) {
                  throw const EkskulFormError(
                    'Jam selesai harus setelah jam mulai.',
                  );
                }
                await api.pembinaSend(
                  '/kegiatan/$periodId/pertemuan',
                  body: {
                    'tanggal': v[0],
                    'jam_mulai': v[1],
                    'jam_selesai': v[2],
                    'lokasi': v[3],
                    if (v[4].isNotEmpty) 'agenda': v[4],
                  },
                );
              },
            );
            if (saved != null) await reload();
          },
        ),
        body: RefreshIndicator(
          onRefresh: reload,
          child: ListView(
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 88),
            children: [
              if (rows.isEmpty) const Text('Belum ada pertemuan.'),
              for (final m in rows)
                Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: AppPanel(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          '${_s(m['tanggal'])} · ${_hm(m['jam_mulai'])}–${_hm(m['jam_selesai'])}',
                          style: const TextStyle(
                            color: navy,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        Text(
                          '${_s(m['lokasi'])}${m['agenda'] == null ? '' : ' · ${_s(m['agenda'])}'}',
                        ),
                        const SizedBox(height: 6),
                        Wrap(
                          spacing: 8,
                          children: [
                            Chip(label: Text(_s(m['status_pertemuan']))),
                            Chip(
                              label: Text(
                                'Presensi: ${_s(m['status_presensi'])}',
                              ),
                            ),
                          ],
                        ),
                        Text(
                          m['penanggung_jawab'] is Map &&
                                  m['penanggung_jawab']['berlaku'] == true
                              ? 'Penanggung jawab: ${m['penanggung_jawab']['nama']}'
                              : 'Penanggung jawab: Guru Pembina',
                        ),
                        Wrap(
                          spacing: 8,
                          children: [
                            OutlinedButton.icon(
                              icon: const Icon(Icons.assignment_ind_outlined),
                              label: const Text('Penanggung Jawab'),
                              onPressed: () async {
                                await Navigator.of(context).push(
                                  MaterialPageRoute<void>(
                                    builder: (_) => EkskulDelegationScreen(
                                      api: api,
                                      periodId: periodId,
                                      meetingId: _s(m['id']),
                                      canAssign:
                                          m['status_pertemuan'] ==
                                              'TERJADWAL' &&
                                          m['status_presensi'] != 'DITUTUP',
                                    ),
                                  ),
                                );
                                await reload();
                              },
                            ),
                            if (m['status_pertemuan'] == 'TERJADWAL' &&
                                m['status_presensi'] == 'BELUM_DIBUKA' &&
                                m['konteks_aktif'] != false) ...[
                              FilledButton(
                                onPressed: () => run(
                                  () => api.pembinaSend(
                                    '/pertemuan/${m['id']}/buka',
                                  ),
                                  'Sesi presensi dibuka.',
                                ),
                                child: const Text('Buka Sesi'),
                              ),
                              OutlinedButton(
                                onPressed: () async {
                                  final saved = await showEkskulForm(
                                    context,
                                    'Batalkan pertemuan',
                                    ['Alasan pembatalan'],
                                    action: 'Batalkan',
                                    onSave: (v) async {
                                      await api.pembinaSend(
                                        '/pertemuan/${m['id']}/batal',
                                        body: {'alasan_batal': v[0]},
                                      );
                                    },
                                  );
                                  if (saved != null) await reload();
                                },
                                child: const Text('Batalkan'),
                              ),
                            ],
                            if (m['status_presensi'] == 'DIBUKA') ...[
                              OutlinedButton(
                                onPressed: () async {
                                  await Navigator.of(context).push(
                                    MaterialPageRoute<void>(
                                      builder: (_) => EkskulAttendanceScreen(
                                        api: api,
                                        meetingId: _s(m['id']),
                                      ),
                                    ),
                                  );
                                  await reload();
                                },
                                child: const Text('Isi Presensi'),
                              ),
                              OutlinedButton(
                                onPressed: () => run(
                                  () => api.pembinaSend(
                                    '/pertemuan/${m['id']}/tutup',
                                  ),
                                  'Sesi ditutup. Presensi yang belum dicatat tetap Belum Diisi.',
                                ),
                                child: const Text('Tutup Sesi'),
                              ),
                            ],
                            if (m['status_presensi'] == 'DITUTUP')
                              OutlinedButton(
                                onPressed: () async {
                                  await Navigator.of(context).push(
                                    MaterialPageRoute<void>(
                                      builder: (_) => EkskulAttendanceScreen(
                                        api: api,
                                        meetingId: _s(m['id']),
                                      ),
                                    ),
                                  );
                                  await reload();
                                },
                                child: const Text('Koreksi Presensi'),
                              ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
            ],
          ),
        ),
      );
    },
  );
}

// ---- Pendaftaran & keanggotaan ----
class _Registrations extends StatelessWidget {
  const _Registrations({
    required this.api,
    required this.periodId,
    required this.activity,
  });
  final AuthApi api;
  final String periodId;
  final Map<String, dynamic> activity;
  @override
  Widget build(BuildContext context) => EkskulAsync(
    load: () => api.pembinaGet('/kegiatan/$periodId/pendaftaran'),
    builder: (context, raw, reload) {
      final rows = _list(raw);
      Future<void> decide(Map<String, dynamic> r, String decision) async {
        if (decision == 'TOLAK') {
          final saved = await showEkskulForm(
            context,
            'Tolak pendaftaran',
            ['Alasan'],
            action: 'Tolak',
            onSave: (v) async {
              await api.pembinaSend(
                '/pendaftaran/${r['id']}/keputusan',
                body: {'keputusan': decision, 'alasan': v[0]},
              );
            },
          );
          if (saved != null) await reload();
          return;
        }
        if (!await confirmEkskulAction(
          context,
          'Terima pendaftaran?',
          'Siswa akan menjadi anggota kegiatan ini.',
        )) {
          return;
        }
        if (!context.mounted) return;
        if (await runEkskulAction(
          context,
          () => api.pembinaSend(
            '/pendaftaran/${r['id']}/keputusan',
            body: {'keputusan': decision},
          ),
          ok: 'Pendaftar diterima.',
        )) {
          await reload();
        }
      }

      return RefreshIndicator(
        onRefresh: reload,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            _RegistrationStatusCard(
              api: api,
              periodId: periodId,
              activity: activity,
            ),
            const SizedBox(height: 16),
            if (rows.isEmpty) const Text('Belum ada pendaftar.'),
            for (final r in rows)
              Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: AppPanel(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        _s(r['siswa']),
                        style: const TextStyle(
                          color: navy,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      Text(
                        'NISN ${_s(r['nisn'])} · ${_s(r['status_keputusan'])}',
                      ),
                      EkskulReviewHistory(reviews: _list(r['tinjauan'] ?? [])),
                      if (r['status_keputusan'] == 'MENUNGGU')
                        Wrap(
                          spacing: 8,
                          children: [
                            FilledButton(
                              onPressed: () => decide(r, 'TERIMA'),
                              child: const Text('Terima'),
                            ),
                            OutlinedButton(
                              onPressed: () => decide(r, 'TOLAK'),
                              child: const Text('Tolak'),
                            ),
                          ],
                        ),
                    ],
                  ),
                ),
              ),
          ],
        ),
      );
    },
  );
}

/// Status pendaftaran periode ekskul dan tombol buka/tutup oleh Pembina.
/// Rentang tanggal pendaftaran (bila ada) diatur Admin; Pembina hanya membuka atau menutup.
class _RegistrationStatusCard extends StatefulWidget {
  const _RegistrationStatusCard({
    required this.api,
    required this.periodId,
    required this.activity,
  });
  final AuthApi api;
  final String periodId;
  final Map<String, dynamic> activity;
  @override
  State<_RegistrationStatusCard> createState() =>
      _RegistrationStatusCardState();
}

class _RegistrationStatusCardState extends State<_RegistrationStatusCard> {
  late String _status = _s(widget.activity['status_pendaftaran']);
  bool _busy = false;

  bool get _open => _status == 'DIBUKA';

  static String _date(dynamic value) {
    final text = _s(value);
    if (text.length < 10) return '';
    final d = DateTime.tryParse(text.substring(0, 10));
    if (d == null) return text;
    const months = [
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'Mei',
      'Jun',
      'Jul',
      'Agu',
      'Sep',
      'Okt',
      'Nov',
      'Des',
    ];
    return '${d.day} ${months[d.month - 1]} ${d.year}';
  }

  Future<void> _toggle() async {
    if (_busy) return;
    final next = _open ? 'DITUTUP' : 'DIBUKA';
    if (!await confirmEkskulAction(
      context,
      _open ? 'Tutup pendaftaran?' : 'Buka pendaftaran?',
      _open
          ? 'Siswa tidak dapat mengajukan pendaftaran baru. Pendaftar yang menunggu tetap bisa diputuskan.'
          : 'Siswa dapat mengajukan pendaftaran. Keputusan terima atau tolak tetap oleh guru.',
    )) {
      return;
    }
    if (!mounted) return;
    setState(() => _busy = true);
    Map<String, dynamic>? saved;
    final ok = await runEkskulAction(
      context,
      () async => saved = Map<String, dynamic>.from(
        await widget.api.pembinaSend(
              '/kegiatan/${widget.periodId}',
              method: 'PATCH',
              body: {'status_pendaftaran': next},
            )
            as Map,
      ),
      ok: next == 'DIBUKA' ? 'Pendaftaran dibuka.' : 'Pendaftaran ditutup.',
    );
    if (!mounted) return;
    setState(() {
      _busy = false;
      if (ok) _status = _s(saved?['status_pendaftaran'] ?? next);
    });
  }

  @override
  Widget build(BuildContext context) {
    final members = int.tryParse(_s(widget.activity['anggota_aktif'])) ?? 0;
    final capacity = int.tryParse(_s(widget.activity['kapasitas']));
    final full = capacity != null && members >= capacity;
    final start = _date(widget.activity['pendaftaran_mulai']);
    final end = _date(widget.activity['pendaftaran_selesai']);
    final today = _today();
    final startRaw = _s(widget.activity['pendaftaran_mulai']);
    final endRaw = _s(widget.activity['pendaftaran_selesai']);
    final outsideWindow =
        (startRaw.length >= 10 &&
            today.compareTo(startRaw.substring(0, 10)) < 0) ||
        (endRaw.length >= 10 && today.compareTo(endRaw.substring(0, 10)) > 0);
    return SchoolCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              const Expanded(
                child: Text(
                  'Status pendaftaran',
                  style: TextStyle(
                    color: navy,
                    fontWeight: FontWeight.w700,
                    fontSize: 15,
                  ),
                ),
              ),
              SchoolStatus(
                _status,
                label: _open ? 'Dibuka' : 'Ditutup',
                color: _open ? cGreen.$1 : muted,
                icon: _open ? Icons.lock_open_rounded : Icons.lock_outline,
              ),
            ],
          ),
          const SizedBox(height: 8),
          Text(
            capacity == null
                ? 'Anggota aktif: $members (tanpa batas kapasitas)'
                : 'Anggota aktif: $members dari kapasitas $capacity',
            style: const TextStyle(color: muted),
          ),
          if (start.isNotEmpty || end.isNotEmpty)
            Text(
              'Rentang pendaftaran: ${start.isEmpty ? '…' : start} – ${end.isEmpty ? '…' : end} (diatur Admin)',
              style: const TextStyle(color: muted),
            ),
          if (_open && (full || outsideWindow)) ...[
            const SizedBox(height: 8),
            Text(
              full
                  ? 'Kapasitas sudah penuh. Siswa masih bisa mengajukan, tetapi pendaftar baru baru bisa diterima bila ada kuota.'
                  : 'Hari ini di luar rentang pendaftaran, siswa belum bisa mendaftar walau pendaftaran dibuka.',
              style: TextStyle(color: cAmber.$1, fontSize: 12),
            ),
          ],
          const SizedBox(height: 12),
          _open
              ? OutlinedButton.icon(
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size.fromHeight(48),
                  ),
                  onPressed: _busy ? null : _toggle,
                  icon: const Icon(Icons.lock_outline),
                  label: Text(_busy ? 'Menyimpan…' : 'Tutup pendaftaran'),
                )
              : FilledButton.icon(
                  style: FilledButton.styleFrom(
                    minimumSize: const Size.fromHeight(48),
                  ),
                  onPressed: _busy ? null : _toggle,
                  icon: const Icon(Icons.lock_open_rounded),
                  label: Text(_busy ? 'Menyimpan…' : 'Buka pendaftaran'),
                ),
        ],
      ),
    );
  }
}

class _Members extends StatelessWidget {
  const _Members({required this.api, required this.periodId});
  final AuthApi api;
  final String periodId;
  @override
  Widget build(BuildContext context) => EkskulAsync(
    load: () => api.pembinaGet('/kegiatan/$periodId/anggota'),
    builder: (context, raw, reload) {
      final rows = _list(raw);
      return RefreshIndicator(
        onRefresh: reload,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            if (rows.isEmpty) const Text('Belum ada anggota.'),
            for (final m in rows)
              Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: AppPanel(
                  child: ListTile(
                    contentPadding: EdgeInsets.zero,
                    title: Text(_s(m['nama'])),
                    subtitle: Text(
                      m['aktif'] == true
                          ? 'Aktif sejak ${_s(m['tanggal_mulai'])}'
                          : 'Berakhir ${_s(m['tanggal_selesai'])} · ${_s(m['alasan_berakhir'])}',
                    ),
                    trailing: m['aktif'] == true
                        ? TextButton(
                            onPressed: () async {
                              final saved = await showEkskulForm(
                                context,
                                'Akhiri keanggotaan',
                                ['Alasan'],
                                action: 'Akhiri',
                                onSave: (v) async {
                                  await api.pembinaSend(
                                    '/anggota/${m['id']}/akhiri',
                                    body: {'alasan': v[0]},
                                  );
                                },
                              );
                              if (saved != null) await reload();
                            },
                            child: const Text('Akhiri'),
                          )
                        : null,
                  ),
                ),
              ),
          ],
        ),
      );
    },
  );
}

// ---- Rekap kehadiran ----
class _Recap extends StatelessWidget {
  const _Recap({required this.api, required this.periodId});
  final AuthApi api;
  final String periodId;
  @override
  Widget build(BuildContext context) => EkskulAsync(
    load: () => api.pembinaGet('/kegiatan/$periodId/rekap'),
    builder: (context, raw, reload) {
      final data = Map<String, dynamic>.from(raw as Map);
      final rows = _list(data['anggota']);
      return RefreshIndicator(
        onRefresh: reload,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Text(
              '${_s(data['total_pertemuan'])} pertemuan selesai',
              style: Theme.of(context).textTheme.titleMedium,
            ),
            for (final r in rows)
              Padding(
                padding: const EdgeInsets.only(top: 10),
                child: AppPanel(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        _s(r['nama']),
                        style: const TextStyle(
                          color: navy,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      Text(
                        'Hadir ${_s(r['hadir'])} · Izin ${_s(r['izin'])} · Sakit ${_s(r['sakit'])} · Alfa ${_s(r['alfa'])}',
                      ),
                      Text(
                        r['persen_hadir'] == null
                            ? 'Belum ada presensi'
                            : 'Kehadiran ${_s(r['persen_hadir'])}%',
                      ),
                    ],
                  ),
                ),
              ),
          ],
        ),
      );
    },
  );
}

// ---- Prestasi ----
class _Achievements extends StatelessWidget {
  const _Achievements({required this.api, required this.periodId});
  final AuthApi api;
  final String periodId;
  static const levels = [
    'SEKOLAH',
    'KECAMATAN',
    'KOTA',
    'PROVINSI',
    'NASIONAL',
    'INTERNASIONAL',
  ];

  @override
  Widget build(BuildContext context) => EkskulAsync(
    load: () => api.pembinaGet('/kegiatan/$periodId/prestasi'),
    builder: (context, raw, reload) {
      final rows = _list(raw);
      return Scaffold(
        floatingActionButton: FloatingActionButton.extended(
          icon: const Icon(Icons.emoji_events_outlined),
          label: const Text('Catat Prestasi'),
          onPressed: () async {
            final done = await Navigator.of(context).push<bool>(
              MaterialPageRoute(
                builder: (_) => _AchievementForm(api: api, periodId: periodId),
              ),
            );
            if (done == true) await reload();
          },
        ),
        body: RefreshIndicator(
          onRefresh: reload,
          child: ListView(
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 88),
            children: [
              if (rows.isEmpty) const Text('Belum ada prestasi tercatat.'),
              for (final a in rows)
                Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: AppPanel(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          _s(a['judul']),
                          style: const TextStyle(
                            color: navy,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        Text(
                          '${_s(a['tingkat_prestasi'])} · ${_s(a['hasil_prestasi'])} · ${_s(a['tanggal'])}',
                        ),
                        Text(
                          ((a['peserta_id_portofolio'] as List?) ?? [])
                              .map((p) => _s((p as Map)['siswa']?['nama']))
                              .join(', '),
                        ),
                      ],
                    ),
                  ),
                ),
            ],
          ),
        ),
      );
    },
  );
}

class _AchievementForm extends StatefulWidget {
  const _AchievementForm({required this.api, required this.periodId});
  final AuthApi api;
  final String periodId;
  @override
  State<_AchievementForm> createState() => _AchievementFormState();
}

class _AchievementFormState extends State<_AchievementForm> {
  static const _levelNames = {
    'SEKOLAH': 'Sekolah',
    'KECAMATAN': 'Kecamatan',
    'KOTA': 'Kota/Kabupaten',
    'PROVINSI': 'Provinsi',
    'NASIONAL': 'Nasional',
    'INTERNASIONAL': 'Internasional',
  };
  final _title = TextEditingController();
  final _result = TextEditingController();
  final _team = TextEditingController();
  final _date = TextEditingController(text: _today());
  final _search = TextEditingController();
  String _level = 'SEKOLAH';
  final _picked = <int, String>{};
  List<Map<String, dynamic>> _found = [];
  bool _saving = false, _searching = false, _searched = false;
  String? _error;

  bool get _dirty =>
      _title.text.trim().isNotEmpty ||
      _result.text.trim().isNotEmpty ||
      _team.text.trim().isNotEmpty ||
      _picked.isNotEmpty;

  @override
  void dispose() {
    for (final c in [_title, _result, _team, _date, _search]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _lookup() async {
    FocusScope.of(context).unfocus();
    setState(() => _searching = true);
    try {
      final rows = _list(
        await widget.api.pembinaGet(
          '/siswa?q=${Uri.encodeQueryComponent(_search.text.trim())}',
        ),
      );
      if (mounted) setState(() => _found = rows);
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(error.toString())));
      }
    } finally {
      if (mounted) {
        setState(() {
          _searching = false;
          _searched = true;
        });
      }
    }
  }

  void _toggle(Map<String, dynamic> student) {
    final id = int.parse(_s(student['id']));
    setState(() {
      if (_picked.remove(id) == null) _picked[id] = _s(student['nama']);
      _error = null;
    });
  }

  /// Pesan kekurangan isian; null bila siap disimpan.
  String? _missing() {
    if (_title.text.trim().isEmpty) return 'Isi judul lomba atau prestasi.';
    if (normalizeDate(_date.text) == null) {
      return 'Tanggal tidak valid. Contoh: 30/11/2026.';
    }
    if (_result.text.trim().isEmpty) return 'Isi hasil, misalnya Juara 1.';
    if (_picked.isEmpty) return 'Pilih minimal satu peserta.';
    if (_picked.length > 1 && _team.text.trim().isEmpty) {
      return 'Nama tim wajib diisi karena peserta lebih dari satu.';
    }
    return null;
  }

  Future<void> _save() async {
    if (_saving) return;
    final missing = _missing();
    if (missing != null) {
      setState(() => _error = missing);
      return;
    }
    setState(() {
      _saving = true;
      _error = null;
    });
    final ok = await runEkskulAction(
      context,
      () => widget.api.pembinaSend(
        '/kegiatan/${widget.periodId}/prestasi',
        body: {
          'judul': _title.text.trim(),
          'tanggal': normalizeDate(_date.text)!,
          'tingkat_prestasi': _level,
          'hasil_prestasi': _result.text.trim(),
          if (_picked.length > 1) 'nama_tim': _team.text.trim(),
          'peserta': _picked.keys.toList(),
        },
      ),
      ok: 'Prestasi dicatat.',
    );
    if (!mounted) return;
    setState(() => _saving = false);
    if (ok) Navigator.pop(context, true);
  }

  Future<void> _close() async {
    if (_saving) return;
    if (_dirty &&
        !await confirmEkskulAction(
          context,
          'Buang perubahan?',
          'Isian prestasi belum disimpan. Buang perubahan dan kembali?',
        )) {
      return;
    }
    if (mounted) Navigator.pop(context);
  }

  @override
  Widget build(BuildContext context) {
    const gap = SizedBox(height: 16);
    final date = EkskulDateTimeField(
      controller: _date,
      kind: EkskulFieldKind.date,
      label: 'Tanggal',
      enabled: !_saving,
    );
    final level = DropdownButtonFormField<String>(
      initialValue: _level,
      isExpanded: true,
      decoration: const InputDecoration(labelText: 'Tingkat'),
      items: [
        for (final l in _Achievements.levels)
          DropdownMenuItem(value: l, child: Text(_levelNames[l] ?? l)),
      ],
      onChanged: _saving ? null : (v) => setState(() => _level = v ?? _level),
    );
    return PopScope(
      canPop: !_dirty && !_saving,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _close();
      },
      child: Scaffold(
        appBar: AppBar(
          title: const Text('Catat Prestasi'),
          leading: IconButton(
            tooltip: 'Kembali',
            onPressed: _close,
            icon: const Icon(Icons.arrow_back),
          ),
        ),
        body: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            SchoolCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const SchoolSectionTitle(
                    'Detail prestasi',
                    icon: Icons.emoji_events_outlined,
                  ),
                  TextField(
                    controller: _title,
                    enabled: !_saving,
                    textCapitalization: TextCapitalization.sentences,
                    onChanged: (_) => setState(() => _error = null),
                    decoration: const InputDecoration(
                      labelText: 'Judul lomba / prestasi',
                      hintText: 'Contoh: Lomba Pionering Kota Padang',
                    ),
                  ),
                  gap,
                  // Tanggal dan tingkat berdampingan bila layar cukup lebar.
                  LayoutBuilder(
                    builder: (context, box) => box.maxWidth >= 360
                        ? Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Expanded(child: date),
                              const SizedBox(width: 12),
                              Expanded(child: level),
                            ],
                          )
                        : Column(children: [date, gap, level]),
                  ),
                  gap,
                  TextField(
                    controller: _result,
                    enabled: !_saving,
                    onChanged: (_) => setState(() => _error = null),
                    decoration: const InputDecoration(
                      labelText: 'Hasil',
                      hintText: 'Contoh: Juara 1',
                    ),
                  ),
                ],
              ),
            ),
            gap,
            SchoolCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const SchoolSectionTitle(
                    'Peserta',
                    icon: Icons.groups_outlined,
                  ),
                  const Text(
                    'Cari siswa berdasarkan nama atau NISN. Siswa dari ekskul lain juga boleh ikut.',
                    style: TextStyle(color: muted, fontSize: 12),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _search,
                    enabled: !_saving,
                    textInputAction: TextInputAction.search,
                    onSubmitted: (_) => _lookup(),
                    decoration: InputDecoration(
                      labelText: 'Cari nama / NISN',
                      prefixIcon: const Icon(Icons.person_search_outlined),
                      suffixIcon: IconButton(
                        tooltip: 'Cari siswa',
                        onPressed: _saving ? null : _lookup,
                        icon: const Icon(Icons.search),
                      ),
                    ),
                  ),
                  if (_searching)
                    const Padding(
                      padding: EdgeInsets.only(top: 12),
                      child: LinearProgressIndicator(),
                    )
                  else if (_searched && _found.isEmpty)
                    const Padding(
                      padding: EdgeInsets.only(top: 12),
                      child: Text(
                        'Tidak ada siswa yang cocok.',
                        style: TextStyle(color: muted),
                      ),
                    ),
                  if (_found.isNotEmpty) ...[
                    const SizedBox(height: 8),
                    for (final student in _found)
                      _StudentPickRow(
                        name: _s(student['nama']),
                        nisn: _s(student['nisn']),
                        selected: _picked.containsKey(
                          int.parse(_s(student['id'])),
                        ),
                        onTap: _saving ? null : () => _toggle(student),
                      ),
                  ],
                  if (_picked.isNotEmpty) ...[
                    const SizedBox(height: 16),
                    Text(
                      'Dipilih (${_picked.length})',
                      style: Theme.of(context).textTheme.titleSmall,
                    ),
                    const SizedBox(height: 8),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        for (final e in _picked.entries)
                          InputChip(
                            label: Text(e.value),
                            onDeleted: _saving
                                ? null
                                : () => setState(() => _picked.remove(e.key)),
                          ),
                      ],
                    ),
                  ],
                  if (_picked.length > 1) ...[
                    gap,
                    TextField(
                      controller: _team,
                      enabled: !_saving,
                      onChanged: (_) => setState(() => _error = null),
                      decoration: const InputDecoration(
                        labelText: 'Nama tim',
                        helperText: 'Wajib karena peserta lebih dari satu.',
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ],
        ),
        bottomNavigationBar: SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (_error != null)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: Text(_error!, style: const TextStyle(color: danger)),
                  ),
                Row(
                  children: [
                    Expanded(
                      child: OutlinedButton(
                        style: OutlinedButton.styleFrom(
                          minimumSize: const Size.fromHeight(48),
                        ),
                        onPressed: _saving ? null : _close,
                        child: const Text('Batal'),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: FilledButton(
                        style: FilledButton.styleFrom(
                          minimumSize: const Size.fromHeight(48),
                        ),
                        onPressed: _saving ? null : _save,
                        child: Text(_saving ? 'Menyimpan…' : 'Simpan'),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Baris hasil pencarian siswa; ketuk untuk memilih atau membatalkan.
class _StudentPickRow extends StatelessWidget {
  const _StudentPickRow({
    required this.name,
    required this.nisn,
    required this.selected,
    required this.onTap,
  });
  final String name, nisn;
  final bool selected;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) => Material(
    color: Colors.transparent,
    child: InkWell(
      borderRadius: BorderRadius.circular(12),
      onTap: onTap,
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 48),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 8),
          child: Row(
            children: [
              Icon(
                selected ? Icons.check_circle : Icons.add_circle_outline,
                color: selected ? cGreen.$1 : muted,
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      name,
                      style: const TextStyle(
                        color: navy,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    Text(
                      'NISN $nisn',
                      style: const TextStyle(color: muted, fontSize: 12),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    ),
  );
}

class _ClubInformation extends StatelessWidget {
  const _ClubInformation({
    required this.api,
    required this.activity,
    required this.onChanged,
  });
  final void Function(Map<String, dynamic>) onChanged;
  final AuthApi api;
  final Map<String, dynamic> activity;
  @override
  Widget build(BuildContext context) => EkskulAsync(
    load: () => api.pembinaGet('/kegiatan'),
    builder: (context, raw, reload) {
      final rows = _list((raw as Map)['activities']);
      final found = rows.where((r) => _s(r['id']) == _s(activity['id']));
      if (found.isEmpty) {
        return const SchoolEmpty('Penugasan ekskul tidak lagi tersedia.');
      }
      final club = found.first;
      return ListView(
        padding: const EdgeInsets.all(16),
        children: [
          SchoolCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  _s(club['nama']),
                  style: Theme.of(context).textTheme.titleLarge,
                ),
                Text('Tahun ajaran: ${_s(club['tahun_ajaran'])}'),
                const SizedBox(height: 12),
                Text(
                  _s(club['deskripsi']).isEmpty
                      ? 'Belum ada deskripsi.'
                      : _s(club['deskripsi']),
                ),
                const SizedBox(height: 16),
                FilledButton.icon(
                  icon: const Icon(Icons.edit_outlined),
                  label: const Text('Ubah informasi ekskul'),
                  onPressed: () async {
                    final ok = await showEkskulForm(
                      context,
                      'Informasi ekskul',
                      ['Nama ekskul', 'Deskripsi (opsional)'],
                      initial: [_s(club['nama']), _s(club['deskripsi'])],
                      optional: {1},
                      onSave: (values) async {
                        await api.pembinaSend(
                          '/kegiatan/${_s(club['id'])}',
                          method: 'PATCH',
                          body: {
                            'nama': values[0],
                            'deskripsi': values[1].isEmpty ? null : values[1],
                          },
                        );
                      },
                    );
                    if (ok != null) {
                      onChanged({...club, 'nama': ok[0], 'deskripsi': ok[1]});
                      await reload();
                    }
                  },
                ),
                const SizedBox(height: 12),
                const Text(
                  'Kelola agenda bertanggal di Pertemuan. Penerimaan anggota dan buka/tutup pendaftaran ada di Pendaftaran.',
                ),
              ],
            ),
          ),
        ],
      );
    },
  );
}
