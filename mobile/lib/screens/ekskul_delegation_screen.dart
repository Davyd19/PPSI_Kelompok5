import 'package:flutter/material.dart';
import '../network/auth_api.dart';
import '../widgets/school_ui.dart';
import '../widgets/ekskul_ui.dart';
import 'ekskul_attendance_screen.dart';

String _text(dynamic value) => value?.toString() ?? '';
List<Map<String, dynamic>> _rows(dynamic value) => (value as List? ?? [])
    .map((r) => Map<String, dynamic>.from(r as Map))
    .toList();
String _assignedName(Map<String, dynamic> task) =>
    _text((task['keanggotaan_ekstrakurikuler'] as Map?)?['siswa']?['nama']);

/// Guru mengatur tugas tanpa memindahkan akun siswa ke workspace guru.
class EkskulDelegationScreen extends StatefulWidget {
  const EkskulDelegationScreen({
    super.key,
    required this.api,
    required this.periodId,
    this.meetingId,
    this.canAssign = true,
    this.embedded = false,
  });
  final AuthApi api;
  final String periodId;
  final String? meetingId;
  final bool canAssign;
  final bool embedded;
  @override
  State<EkskulDelegationScreen> createState() => _EkskulDelegationScreenState();
}

class _EkskulDelegationScreenState extends State<EkskulDelegationScreen> {
  String? _selected;
  bool _busy = false;
  String? _error;
  bool get _meeting => widget.meetingId != null;
  String get _path => _meeting
      ? '/pertemuan/${widget.meetingId}/penanggung-jawab'
      : '/kegiatan/${widget.periodId}/pengurus-pendaftaran';
  late Future<List<dynamic>> _future = _load();
  Future<List<dynamic>> _load() => Future.wait([
    widget.api.pembinaGet(_path),
    widget.api.pembinaGet('/kegiatan/${widget.periodId}/anggota'),
  ]);
  void _reload() {
    if (mounted) {
      setState(() {
        _future = _load();
      });
    }
  }

  Future<void> _assign() async {
    if (_busy || _selected == null) return;
    if (!await confirmEkskulAction(
      context,
      'Tugaskan anggota?',
      _meeting
          ? 'Anggota ini menjadi penanggung jawab satu pertemuan. Penugasan sebelumnya akan diakhiri.'
          : 'Anggota membantu pemeriksaan pendaftaran. Keputusan akhir tetap oleh guru.',
    )) {
      return;
    }
    if (!mounted) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await widget.api.pembinaSend(
        _path,
        body: {'id_keanggotaan': int.parse(_selected!)},
      );
      if (mounted) setState(() => _selected = null);
      _reload();
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _revoke(Map<String, dynamic> task) async {
    if (_busy ||
        !await confirmEkskulAction(
          context,
          'Cabut tugas anggota?',
          'Akses pengelolaan ${_assignedName(task)} dihentikan. Riwayat tetap tersimpan.',
        )) {
      return;
    }
    if (!mounted) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await widget.api.pembinaSend(
        _meeting ? '$_path/cabut' : '/pengurus-pendaftaran/${task['id']}/cabut',
        body: _meeting ? {'id_penugasan': task['id']} : {},
      );
      _reload();
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: widget.embedded
        ? null
        : AppBar(
            title: Text(
              _meeting ? 'Penanggung Jawab Pertemuan' : 'Pengurus Pendaftaran',
            ),
          ),
    body: FutureBuilder<List<dynamic>>(
      future: _future,
      builder: (context, snapshot) {
        if (snapshot.connectionState != ConnectionState.done) {
          return const SchoolLoading();
        }
        if (snapshot.hasError) {
          return Center(
            child: SchoolEmpty(snapshot.error.toString(), onRetry: _reload),
          );
        }
        final tasks = _rows(snapshot.data![0]);
        final today = DateTime.now().toIso8601String().substring(0, 10);
        final members = _rows(snapshot.data![1])
            .where(
              (r) =>
                  r['aktif'] == true &&
                  _text(r['tanggal_mulai']).compareTo(today) <= 0,
            )
            .toList();
        return ListView(
          padding: const EdgeInsets.all(16),
          children: [
            SchoolCard(
              child: Text(
                _meeting
                    ? 'Secara bawaan pertemuan dikelola guru Pembina. Satu anggota dapat ditugaskan untuk presensi manual, termasuk kehadirannya sendiri. Guru tetap dapat memantau dan mengoreksi.'
                    : 'Pengurus dapat memberi rekomendasi Terima atau Tolak beserta catatan. Penerimaan dan penolakan akhir tetap dilakukan guru Pembina.',
              ),
            ),
            const SizedBox(height: 16),
            SchoolCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  DropdownButtonFormField<String>(
                    key: ValueKey(_selected),
                    initialValue: _selected,
                    isExpanded: true,
                    decoration: const InputDecoration(
                      labelText: 'Anggota aktif',
                    ),
                    items: members
                        .map(
                          (m) => DropdownMenuItem(
                            value: _text(m['id']),
                            child: Text(
                              _text(m['nama']),
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                        )
                        .toList(),
                    onChanged: _busy || !widget.canAssign
                        ? null
                        : (value) => setState(() => _selected = value),
                  ),
                  if (members.isEmpty)
                    const Padding(
                      padding: EdgeInsets.only(top: 12),
                      child: Text(
                        'Belum ada anggota aktif yang dapat ditugaskan.',
                      ),
                    ),
                  const SizedBox(height: 12),
                  FilledButton(
                    onPressed: _busy || !widget.canAssign || _selected == null
                        ? null
                        : _assign,
                    child: Text(_busy ? 'Menyimpan…' : 'Tugaskan Anggota'),
                  ),
                  if (_error != null)
                    Text(
                      _error!,
                      style: TextStyle(
                        color: Theme.of(context).colorScheme.error,
                      ),
                    ),
                ],
              ),
            ),
            const SizedBox(height: 16),
            const SchoolSectionTitle('Riwayat Penugasan', icon: Icons.history),
            if (tasks.isEmpty)
              SchoolEmpty(
                _meeting
                    ? 'Belum ada penugasan anggota. Pertemuan tetap dikelola guru.'
                    : 'Belum ada pengurus pendaftaran.',
              ),
            for (final task in tasks)
              Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: SchoolCard(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        _assignedName(task),
                        style: Theme.of(context).textTheme.titleSmall,
                      ),
                      Text(
                        task['waktu_berakhir'] == null
                            ? 'Belum dicabut • akses mengikuti keanggotaan aktif'
                            : 'Penugasan berakhir',
                      ),
                      Text('Mulai: ${_text(task['waktu_mulai'])}'),
                      if (task['waktu_berakhir'] == null)
                        OutlinedButton(
                          onPressed: _busy ? null : () => _revoke(task),
                          child: const Text('Cabut Tugas'),
                        ),
                    ],
                  ),
                ),
              ),
          ],
        );
      },
    ),
  );
}

class EkskulReviewHistory extends StatelessWidget {
  const EkskulReviewHistory({super.key, required this.reviews});
  final List<Map<String, dynamic>> reviews;
  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      if (reviews.isNotEmpty)
        const Padding(
          padding: EdgeInsets.symmetric(vertical: 8),
          child: Text(
            'Rekomendasi Pengurus',
            style: TextStyle(fontWeight: FontWeight.w700),
          ),
        ),
      for (final review in reviews)
        Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: Text(
            '${_text(review['pemeriksa'])} • ${_text(review['rekomendasi'])}\n${_text(review['catatan'])}\n${_text(review['waktu'])}',
          ),
        ),
    ],
  );
}

class StudentEkskulTasksShortcut extends StatefulWidget {
  const StudentEkskulTasksShortcut({super.key, required this.api});
  final AuthApi api;
  @override
  State<StudentEkskulTasksShortcut> createState() =>
      _StudentEkskulTasksShortcutState();
}

class _StudentEkskulTasksShortcutState
    extends State<StudentEkskulTasksShortcut> {
  late Future<dynamic> _future = widget.api.ekskulTasksGet('');
  void _reload() {
    if (mounted) setState(() => _future = widget.api.ekskulTasksGet(''));
  }

  @override
  Widget build(BuildContext context) => FutureBuilder<dynamic>(
    future: _future,
    builder: (context, snapshot) {
      if (snapshot.connectionState != ConnectionState.done) {
        return const SizedBox.shrink();
      }
      final map = snapshot.data is Map ? snapshot.data as Map : null;
      final count =
          _rows(map?['pertemuan']).length + _rows(map?['pendaftaran']).length;
      if (!snapshot.hasError && count == 0) return const SizedBox.shrink();
      return Padding(
        padding: const EdgeInsets.only(top: 16),
        child: SchoolCard(
          child: ListTile(
            contentPadding: EdgeInsets.zero,
            leading: const Icon(Icons.assignment_ind_outlined),
            title: const Text('Tugas Ekskul'),
            subtitle: Text(
              snapshot.hasError
                  ? 'Periksa tugas pengelolaan ekstrakurikuler'
                  : '$count tugas pengelolaan',
            ),
            trailing: const Icon(Icons.chevron_right),
            onTap: () async {
              await Navigator.of(context).push(
                MaterialPageRoute<void>(
                  builder: (_) => StudentEkskulTasksScreen(api: widget.api),
                ),
              );
              _reload();
            },
          ),
        ),
      );
    },
  );
}

class StudentEkskulTasksScreen extends StatelessWidget {
  const StudentEkskulTasksScreen({super.key, required this.api});
  final AuthApi api;
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Tugas Ekskul')),
    body: EkskulAsync(
      load: () => api.ekskulTasksGet(''),
      builder: (context, raw, reload) {
        final data = raw as Map;
        final meetings = _rows(data['pertemuan']),
            registrations = _rows(data['pendaftaran']);
        return RefreshIndicator(
          onRefresh: reload,
          child: ListView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.all(16),
            children: [
              if (meetings.isEmpty && registrations.isEmpty)
                const SchoolEmpty(
                  'Belum ada tugas ekskul aktif. Tugas muncul setelah guru Pembina menunjuk Anda.',
                ),
              if (meetings.isNotEmpty)
                const SchoolSectionTitle(
                  'Penanggung Jawab Pertemuan',
                  icon: Icons.event_note,
                ),
              for (final meeting in meetings)
                Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: SchoolCard(
                    child: ListTile(
                      contentPadding: EdgeInsets.zero,
                      title: Text(_text((meeting['ekskul'] as Map)['nama'])),
                      subtitle: Text(
                        '${_text(meeting['tanggal'])} • ${_text(meeting['agenda'] ?? meeting['lokasi'])}',
                      ),
                      trailing: const Icon(Icons.chevron_right),
                      onTap: () async {
                        await Navigator.of(context).push(
                          MaterialPageRoute<void>(
                            builder: (_) => _DelegatedMeeting(
                              api: api,
                              id: _text(meeting['id']),
                            ),
                          ),
                        );
                        await reload();
                      },
                    ),
                  ),
                ),
              if (registrations.isNotEmpty)
                const SchoolSectionTitle(
                  'Pengurus Pendaftaran',
                  icon: Icons.person_search_outlined,
                ),
              for (final task in registrations)
                Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: SchoolCard(
                    child: ListTile(
                      contentPadding: EdgeInsets.zero,
                      title: Text(_text((task['ekskul'] as Map)['nama'])),
                      subtitle: Text(
                        _text((task['ekskul'] as Map)['tahun_ajaran']),
                      ),
                      trailing: const Icon(Icons.chevron_right),
                      onTap: () async {
                        await Navigator.of(context).push(
                          MaterialPageRoute<void>(
                            builder: (_) => _RegistrationReviews(
                              api: api,
                              periodId: _text((task['ekskul'] as Map)['id']),
                            ),
                          ),
                        );
                        await reload();
                      },
                    ),
                  ),
                ),
            ],
          ),
        );
      },
    ),
  );
}

class _DelegatedMeeting extends StatelessWidget {
  const _DelegatedMeeting({required this.api, required this.id});
  final AuthApi api;
  final String id;
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Kelola Pertemuan')),
    body: EkskulAsync(
      load: () => api.ekskulTasksGet('/pertemuan/$id'),
      builder: (context, raw, reload) {
        final meeting = (raw as Map)['pertemuan'] as Map;
        Future<void> action(String type) async {
          if (type == 'tutup' &&
              !await confirmEkskulAction(
                context,
                'Tutup presensi?',
                'Catatan kosong tetap Belum Diisi. Setelah ditutup, koreksi hanya oleh guru.',
              )) {
            return;
          }
          if (!context.mounted) return;
          final ok = await runEkskulAction(
            context,
            () => api.ekskulTasksSend('/pertemuan/$id/$type'),
            ok: type == 'buka' ? 'Presensi dibuka.' : 'Presensi ditutup.',
            onDenied: () {
              if (context.mounted) Navigator.pop(context);
            },
          );
          if (ok) await reload();
        }

        return ListView(
          padding: const EdgeInsets.all(16),
          children: [
            SchoolCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    _text(meeting['agenda'] ?? meeting['lokasi']),
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                  Text(
                    '${_text(meeting['tanggal'])} • ${_text(meeting['jam_mulai'])}–${_text(meeting['jam_selesai'])} WIB',
                  ),
                  Text(_text(meeting['lokasi'])),
                  const SizedBox(height: 12),
                  Text('Presensi: ${_text(meeting['status_presensi'])}'),
                  const Text(
                    'Tugas ini hanya untuk pertemuan yang ditunjuk. Anda boleh mencatat kehadiran sendiri secara manual.',
                  ),
                  if (meeting['status_pertemuan'] == 'TERJADWAL' &&
                      meeting['status_presensi'] == 'BELUM_DIBUKA')
                    FilledButton(
                      onPressed: () => action('buka'),
                      child: const Text('Buka Presensi'),
                    ),
                  if (meeting['status_presensi'] == 'DIBUKA') ...[
                    FilledButton(
                      onPressed: () async {
                        await Navigator.of(context).push(
                          MaterialPageRoute<void>(
                            builder: (_) => EkskulAttendanceScreen(
                              api: api,
                              meetingId: id,
                              delegated: true,
                            ),
                          ),
                        );
                        await reload();
                      },
                      child: const Text('Catat Presensi'),
                    ),
                    OutlinedButton(
                      onPressed: () => action('tutup'),
                      child: const Text('Tutup Presensi'),
                    ),
                  ],
                  if (meeting['status_presensi'] == 'DITUTUP')
                    const Text(
                      'Sesi sudah ditutup. Hubungi guru Pembina untuk koreksi.',
                    ),
                ],
              ),
            ),
          ],
        );
      },
    ),
  );
}

class _RegistrationReviews extends StatelessWidget {
  const _RegistrationReviews({required this.api, required this.periodId});
  final AuthApi api;
  final String periodId;
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Pemeriksaan Pendaftaran')),
    body: EkskulAsync(
      load: () => api.ekskulTasksGet('/periode/$periodId/pendaftaran'),
      builder: (context, raw, reload) {
        final rows = _rows(raw);
        return ListView(
          padding: const EdgeInsets.all(16),
          children: [
            const SchoolCard(
              child: Text(
                'Anda memberi rekomendasi. Keputusan akhir penerimaan atau penolakan tetap dilakukan guru Pembina.',
              ),
            ),
            const SizedBox(height: 16),
            if (rows.isEmpty) const SchoolEmpty('Belum ada pendaftar.'),
            for (final row in rows)
              Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: SchoolCard(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Text(
                        _text((row['siswa'] as Map)['nama']),
                        style: Theme.of(context).textTheme.titleSmall,
                      ),
                      Text(
                        'NISN ${_text((row['siswa'] as Map)['nisn'])} • ${_text(row['status_keputusan'])}',
                      ),
                      EkskulReviewHistory(reviews: _rows(row['tinjauan'])),
                      if (row['status_keputusan'] == 'MENUNGGU')
                        OutlinedButton(
                          onPressed: () async {
                            final saved = await Navigator.of(context)
                                .push<bool>(
                                  MaterialPageRoute(
                                    builder: (_) => _RecommendationForm(
                                      api: api,
                                      registrationId: _text(row['id']),
                                    ),
                                  ),
                                );
                            if (saved == true) await reload();
                          },
                          child: const Text('Beri Rekomendasi'),
                        ),
                    ],
                  ),
                ),
              ),
          ],
        );
      },
    ),
  );
}

class _RecommendationForm extends StatefulWidget {
  const _RecommendationForm({required this.api, required this.registrationId});
  final AuthApi api;
  final String registrationId;
  @override
  State<_RecommendationForm> createState() => _RecommendationFormState();
}

class _RecommendationFormState extends State<_RecommendationForm> {
  final _note = TextEditingController();
  final _key = GlobalKey<FormState>();
  String _recommendation = 'TERIMA';
  String? _error;
  bool _busy = false, _denied = false;
  bool get _dirty => _note.text.isNotEmpty || _recommendation != 'TERIMA';
  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  Future<void> _close() async {
    if (_busy) return;
    if (_dirty &&
        !await confirmEkskulAction(
          context,
          'Buang isian?',
          'Rekomendasi belum disimpan.',
        )) {
      return;
    }
    if (mounted) Navigator.pop(context, false);
  }

  Future<void> _save() async {
    if (_busy || _denied || !_key.currentState!.validate()) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await widget.api.ekskulTasksSend(
        '/pendaftaran/${widget.registrationId}/tinjauan',
        body: {'rekomendasi': _recommendation, 'catatan': _note.text.trim()},
      );
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = e.toString();
          if (e is AuthError && [403, 409].contains(e.status)) _denied = true;
        });
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: !_busy && !_dirty,
    onPopInvokedWithResult: (didPop, _) {
      if (!didPop) _close();
    },
    child: Scaffold(
      appBar: AppBar(
        title: const Text('Rekomendasi Pendaftaran'),
        leading: IconButton(
          onPressed: _close,
          icon: const Icon(Icons.arrow_back),
        ),
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          SchoolCard(
            child: Form(
              key: _key,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  DropdownButtonFormField<String>(
                    initialValue: _recommendation,
                    decoration: const InputDecoration(labelText: 'Rekomendasi'),
                    items: const [
                      DropdownMenuItem(value: 'TERIMA', child: Text('Terima')),
                      DropdownMenuItem(value: 'TOLAK', child: Text('Tolak')),
                    ],
                    onChanged: _busy || _denied
                        ? null
                        : (v) => setState(() => _recommendation = v!),
                  ),
                  const SizedBox(height: 16),
                  TextFormField(
                    controller: _note,
                    enabled: !_busy && !_denied,
                    maxLength: 2000,
                    minLines: 3,
                    maxLines: 6,
                    decoration: const InputDecoration(
                      labelText: 'Catatan pemeriksaan',
                    ),
                    onChanged: (_) => setState(() {}),
                    validator: (v) => v == null || v.trim().isEmpty
                        ? 'Catatan wajib diisi.'
                        : null,
                  ),
                  if (_error != null)
                    Text(
                      _error!,
                      style: TextStyle(
                        color: Theme.of(context).colorScheme.error,
                      ),
                    ),
                  const SizedBox(height: 12),
                  FilledButton(
                    onPressed: _busy || _denied ? null : _save,
                    child: Text(_busy ? 'Menyimpan…' : 'Simpan Rekomendasi'),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    ),
  );
}
