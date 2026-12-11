import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../../network/auth_api.dart';
import '../../theme.dart';
import '../../widgets/account_avatar.dart';
import '../../widgets/school_ui.dart';
import '../profile_view.dart';
import 'achievement_submissions.dart';
import 'kesiswaan_ui.dart';
import 'proposals.dart';
import 'report_form.dart';

enum _Tab {
  home('Beranda', Icons.grid_view_outlined),
  reports('Pelanggaran', Icons.report_outlined),
  achievements('Prestasi', Icons.emoji_events_outlined),
  clubs('Ekskul Binaan', Icons.groups_outlined),
  profile('Profil', Icons.person_outline);

  const _Tab(this.label, this.icon);
  final String label;
  final IconData icon;
}

/// Workspace Kesiswaan mengikuti pola Guru. Mode embedded berada di dalam tab
/// Guru, jadi tidak menggambar bilah navigasi kedua.
class KesiswaanWorkspace extends StatefulWidget {
  const KesiswaanWorkspace({
    super.key,
    required this.api,
    required this.profile,
    required this.onLogout,
    this.embedded = false,
  });
  final AuthApi api;
  final AccountProfile profile;
  final Future<void> Function() onLogout;
  final bool embedded;
  @override
  State<KesiswaanWorkspace> createState() => _KesiswaanWorkspaceState();
}

class _KesiswaanWorkspaceState extends State<KesiswaanWorkspace> {
  _Tab _active = _Tab.home;
  final _showProposals = ValueNotifier<bool>(false);
  final _keys = <_Tab, GlobalKey<NavigatorState>>{};
  final _visited = <_Tab>{_Tab.home};

  void _select(_Tab tab) => setState(() {
    _active = tab;
    _visited.add(tab);
  });

  Future<void> _back() async {
    final navigator = _keys[_active]?.currentState;
    if (navigator != null && navigator.canPop()) {
      await navigator.maybePop();
    } else if (_active != _Tab.home) {
      _select(_Tab.home);
    } else {
      await SystemNavigator.pop();
    }
  }

  void _openEmbedded(_Tab tab) => Navigator.of(context).push(
    MaterialPageRoute<void>(
      builder: (_) => PortalTone.forRoles(
        widget.profile.roles,
        child: _page(tab, embeddedFeature: true),
      ),
    ),
  );

  @override
  void dispose() {
    _showProposals.dispose();
    super.dispose();
  }

  void _openReports({bool proposals = false}) {
    _showProposals.value = proposals;
    widget.embedded ? _openEmbedded(_Tab.reports) : _select(_Tab.reports);
  }

  Widget _home() => _KesiswaanHome(
    api: widget.api,
    name: widget.profile.name,
    onReports: () => _openReports(),
    onProposals: () => _openReports(proposals: true),
    onAchievements: () => widget.embedded
        ? _openEmbedded(_Tab.achievements)
        : _select(_Tab.achievements),
    onClubs: () =>
        widget.embedded ? _openEmbedded(_Tab.clubs) : _select(_Tab.clubs),
  );

  Widget _page(_Tab tab, {bool embeddedFeature = false}) => Scaffold(
    appBar: AppBar(
      leading: embeddedFeature
          ? BackButton(onPressed: () => Navigator.of(context).pop())
          : null,
      title: SchoolPageTitle(
        title: tab == _Tab.home ? 'Beranda Kesiswaan' : tab.label,
        accent: PortalTone.of(context).color,
      ),
      actions: [
        if (!embeddedFeature && tab != _Tab.profile)
          IconButton(
            tooltip: 'Buka profil',
            onPressed: () => _select(_Tab.profile),
            icon: AccountAvatar(api: widget.api),
          ),
      ],
    ),
    body: SafeArea(
      top: false,
      bottom: false,
      child: switch (tab) {
        _Tab.home => _home(),
        _Tab.reports => _KesiswaanReports(
          api: widget.api,
          showProposals: _showProposals,
        ),
        _Tab.achievements => _KesiswaanAchievements(api: widget.api),
        _Tab.clubs => _KesiswaanList(
          api: widget.api,
          path: '/kesiswaan-mobile/clubs',
          empty: 'Belum ada ekskul yang ditugaskan kepada akun ini.',
          heading: 'Ekskul yang dibina',
          description:
              'Daftar ekstrakurikuler yang menjadi tanggung jawab Anda.',
          icon: Icons.groups_outlined,
          title: (item) => '${item['nama'] ?? '-'}',
          detail: (item) =>
              '${item['tahun_ajaran'] ?? '-'} · ${item['jumlah_anggota'] ?? 0} anggota',
        ),
        _Tab.profile => ProfileView(
          api: widget.api,
          profile: widget.profile,
          busy: false,
          onLogout: () => widget.onLogout(),
        ),
      },
    ),
  );

  @override
  Widget build(BuildContext context) => PortalTone.forRoles(
    widget.profile.roles,
    child: Builder(
      builder: (context) {
        if (widget.embedded) return _home();
        return PopScope<Object?>(
          canPop: false,
          onPopInvokedWithResult: (didPop, _) {
            if (!didPop) _back();
          },
          child: Scaffold(
            body: Stack(
              children: [
                for (final tab in _Tab.values)
                  if (_visited.contains(tab))
                    Offstage(
                      offstage: _active != tab,
                      child: TickerMode(
                        enabled: _active == tab,
                        child: Navigator(
                          key: _keys.putIfAbsent(
                            tab,
                            () => GlobalKey<NavigatorState>(),
                          ),
                          onGenerateRoute: (_) => MaterialPageRoute<void>(
                            builder: (_) => _page(tab),
                          ),
                        ),
                      ),
                    ),
              ],
            ),
            bottomNavigationBar: NavigationBar(
              indicatorColor: brandMid,
              selectedIndex: _Tab.values.indexOf(_active),
              labelBehavior: MediaQuery.textScalerOf(context).scale(12) > 17
                  ? NavigationDestinationLabelBehavior.onlyShowSelected
                  : NavigationDestinationLabelBehavior.alwaysShow,
              onDestinationSelected: (index) => _select(_Tab.values[index]),
              destinations: [
                for (final tab in _Tab.values)
                  NavigationDestination(
                    icon: Icon(tab.icon, color: muted),
                    selectedIcon: Icon(tab.icon, color: Colors.white),
                    label: switch (tab) {
                      _Tab.reports => 'Laporan',
                      _Tab.clubs => 'Ekskul',
                      _ => tab.label,
                    },
                  ),
              ],
            ),
          ),
        );
      },
    ),
  );
}

class _KesiswaanHome extends StatefulWidget {
  const _KesiswaanHome({
    required this.api,
    required this.name,
    required this.onReports,
    required this.onProposals,
    required this.onAchievements,
    required this.onClubs,
  });
  final AuthApi api;
  final String name;
  final VoidCallback onReports, onProposals, onAchievements, onClubs;
  @override
  State<_KesiswaanHome> createState() => _KesiswaanHomeState();
}

class _KesiswaanHomeState extends State<_KesiswaanHome> {
  Map<String, dynamic>? _data;
  bool _loading = true, _failed = false;
  final _previews = <String, List<dynamic>>{};
  final _previewFailed = <String>{};
  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final previews = [
      '/kesiswaan-mobile/proposals',
      '/kesiswaan-mobile/achievement-submissions',
      '/kesiswaan-mobile/clubs',
    ];
    setState(() {
      _loading = true;
      _failed = false;
      _previewFailed.clear();
    });
    final previewRequests = previews.map(_loadPreview).toList();
    try {
      final data = await widget.api.send('/kesiswaan-mobile/dashboard');
      if (mounted) {
        setState(() => _data = Map<String, dynamic>.from(data as Map));
      }
    } catch (_) {
      if (mounted) setState(() => _failed = true);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
    await Future.wait(previewRequests);
  }

  Future<void> _loadPreview(String path) async {
    try {
      final rows = await widget.api.send(path);
      if (mounted) {
        setState(() => _previews[path] = List<dynamic>.from(rows as List));
      }
    } catch (_) {
      if (mounted) setState(() => _previewFailed.add(path));
    }
  }

  Widget _previewSection({
    required String path,
    required String heading,
    required IconData icon,
    required VoidCallback onOpen,
    required String Function(Map<String, dynamic>) title,
    required String Function(Map<String, dynamic>) subtitle,
    Object? Function(Map<String, dynamic>)? status,
  }) {
    final rows = _previews[path];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const SizedBox(height: 20),
        SchoolSectionTitle(heading, icon: icon),
        if (_previewFailed.contains(path))
          SchoolEmpty(
            'Data belum dapat dimuat.',
            onRetry: () => _loadPreview(path),
          )
        else if (rows == null)
          const SchoolLoading()
        else if (rows.isEmpty)
          SchoolCard(child: Text('Belum ada $heading.'))
        else ...[
          for (final raw in rows.take(2))
            Builder(
              builder: (context) {
                final item = Map<String, dynamic>.from(raw as Map);
                return KesiswaanRecordCard(
                  title: title(item),
                  subtitle: subtitle(item),
                  icon: icon,
                  status: status?.call(item),
                  onTap: onOpen,
                );
              },
            ),
          Align(
            alignment: Alignment.centerRight,
            child: TextButton.icon(
              onPressed: onOpen,
              icon: const Icon(Icons.arrow_forward),
              label: Text('Lihat semua $heading'),
            ),
          ),
        ],
      ],
    );
  }

  int get _pending {
    final rows = _data?['reports'];
    if (rows is! List) return 0;
    for (final row in rows) {
      if (row is Map && row['status_verifikasi'] == 'MENUNGGU') {
        return int.tryParse('${row['total']}') ?? 0;
      }
    }
    return 0;
  }

  Widget _queueSection() {
    final queue = _data?['queue'];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const SizedBox(height: 20),
        const SchoolSectionTitle(
          'Laporan menunggu',
          icon: Icons.pending_actions_outlined,
        ),
        if (_loading)
          const SchoolLoading()
        else if (_failed)
          const SchoolCard(child: Text('Ringkasan laporan belum tersedia.'))
        else if (queue is! List || queue.isEmpty)
          const SchoolCard(
            child: Text('Tidak ada laporan yang menunggu verifikasi.'),
          )
        else ...[
          for (final raw in queue.take(2))
            Builder(
              builder: (context) {
                final item = Map<String, dynamic>.from(raw as Map);
                return KesiswaanRecordCard(
                  title: '${item['siswa'] ?? '-'} · ${item['kategori'] ?? '-'}',
                  subtitle: '${item['waktu_kejadian'] ?? ''}',
                  icon: Icons.report_outlined,
                  status: item['status_verifikasi'],
                  onTap: widget.onReports,
                );
              },
            ),
        ],
      ],
    );
  }

  @override
  Widget build(BuildContext context) => RefreshIndicator(
    onRefresh: _load,
    child: Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 620),
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 14, 16, 24),
          children: [
            SchoolGreeting(
              name: widget.name,
              first: (
                icon: Icons.pending_actions_outlined,
                value: _loading
                    ? '…'
                    : _failed
                    ? '–'
                    : '$_pending',
                label: 'Laporan menunggu',
              ),
              second: (
                icon: Icons.support_agent_outlined,
                value: _loading
                    ? '…'
                    : _failed
                    ? '–'
                    : '${_data?['active_cases'] ?? 0}',
                label: 'Penanganan aktif',
              ),
              onFirstTap: widget.onReports,
            ),
            const SizedBox(height: 20),
            const SchoolSectionTitle(
              'Menu Kesiswaan',
              icon: Icons.apps_rounded,
            ),
            SchoolMenuGrid(
              items: [
                SchoolMenuItem(
                  'Pelanggaran',
                  Icons.report_outlined,
                  schoolRed,
                  widget.onReports,
                ),
                SchoolMenuItem(
                  'Prestasi',
                  Icons.emoji_events_outlined,
                  schoolOrange,
                  widget.onAchievements,
                ),
                SchoolMenuItem(
                  'Ekskul Binaan',
                  Icons.groups_outlined,
                  schoolBlue,
                  widget.onClubs,
                ),
              ],
            ),
            _queueSection(),
            _previewSection(
              path: '/kesiswaan-mobile/proposals',
              heading: 'Usulan tindak lanjut',
              icon: Icons.assignment_outlined,
              onOpen: widget.onProposals,
              title: (item) =>
                  '${item['penanganan_siswa']?['siswa']?['nama'] ?? item['laporan_pelanggaran']?['siswa']?['nama'] ?? 'Siswa'} · ${item['jenis'] ?? 'Usulan'}',
              subtitle: (item) => '${item['ringkasan_diizinkan'] ?? '-'}',
              status: (item) => item['status_usulan'],
            ),
            _previewSection(
              path: '/kesiswaan-mobile/achievement-submissions',
              heading: 'Pengajuan prestasi',
              icon: Icons.emoji_events_outlined,
              onOpen: widget.onAchievements,
              title: (item) => '${item['judul'] ?? 'Prestasi'}',
              subtitle: (item) => '${item['siswa']?['nama'] ?? '-'}',
              status: (item) => item['status'],
            ),
            _previewSection(
              path: '/kesiswaan-mobile/clubs',
              heading: 'Ekskul binaan',
              icon: Icons.groups_outlined,
              onOpen: widget.onClubs,
              title: (item) => '${item['nama'] ?? 'Ekskul'}',
              subtitle: (item) =>
                  '${item['tahun_ajaran'] ?? '-'} · ${item['jumlah_anggota'] ?? 0} anggota',
            ),
            if (_failed) ...[
              const SizedBox(height: 16),
              SchoolEmpty(
                'Ringkasan belum dapat dimuat.',
                icon: Icons.cloud_off_outlined,
                onRetry: _load,
              ),
            ],
          ],
        ),
      ),
    ),
  );
}

typedef _ItemText = String Function(Map<String, dynamic> item);

class _KesiswaanList extends StatefulWidget {
  const _KesiswaanList({
    required this.api,
    required this.path,
    required this.empty,
    required this.title,
    required this.detail,
    required this.icon,
    this.heading,
    this.description,
    this.onTap,
    this.refresh = 0,
  });
  final AuthApi api;
  final String path, empty;
  final String? heading, description;
  final IconData icon;
  final _ItemText title, detail;
  final Future<void> Function(Map<String, dynamic> item)? onTap;
  final int refresh;
  @override
  State<_KesiswaanList> createState() => _KesiswaanListState();
}

class _KesiswaanListState extends State<_KesiswaanList> {
  bool _loading = true, _failed = false;
  List<dynamic> _items = [];
  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void didUpdateWidget(covariant _KesiswaanList old) {
    super.didUpdateWidget(old);
    if (old.refresh != widget.refresh || old.path != widget.path) _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _failed = false;
    });
    try {
      final data = await widget.api.send(widget.path);
      if (mounted) setState(() => _items = List<dynamic>.from(data as List));
    } catch (_) {
      if (mounted) setState(() => _failed = true);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 14, 16, 100),
        children: [
          Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 620),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  if (widget.heading != null &&
                      widget.path == '/kesiswaan-mobile/clubs') ...[
                    SchoolContextHeader(
                      title: widget.heading!,
                      subtitle: widget.description,
                      icon: widget.icon,
                    ),
                    const SizedBox(height: 20),
                  ],
                  SchoolSectionTitle(
                    widget.path == '/kesiswaan-mobile/clubs'
                        ? 'Daftar ekskul'
                        : widget.heading ?? 'Daftar catatan',
                    icon: widget.icon,
                  ),
                  if (_loading)
                    const SchoolLoading()
                  else if (_failed)
                    SchoolEmpty('Data belum dapat dimuat.', onRetry: _load)
                  else if (_items.isEmpty)
                    SchoolEmpty(widget.empty)
                  else
                    for (final raw in _items)
                      Builder(
                        builder: (context) {
                          final item = Map<String, dynamic>.from(raw as Map);
                          return KesiswaanRecordCard(
                            title: widget.title(item),
                            subtitle: widget.detail(item),
                            icon: widget.icon,
                            status: item['status_verifikasi'],
                            onTap: widget.onTap == null
                                ? null
                                : () => widget.onTap!(item),
                          );
                        },
                      ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _KesiswaanReports extends StatefulWidget {
  const _KesiswaanReports({required this.api, required this.showProposals});
  final AuthApi api;
  final ValueNotifier<bool> showProposals;
  @override
  State<_KesiswaanReports> createState() => _KesiswaanReportsState();
}

class _KesiswaanReportsState extends State<_KesiswaanReports> {
  bool _reports = true;
  int _revision = 0;
  @override
  void initState() {
    super.initState();
    _reports = !widget.showProposals.value;
    widget.showProposals.addListener(_syncTab);
  }

  void _syncTab() => setState(() => _reports = !widget.showProposals.value);

  @override
  void dispose() {
    widget.showProposals.removeListener(_syncTab);
    super.dispose();
  }

  Future<void> _create() async {
    final saved = await Navigator.of(context).push<bool>(
      MaterialPageRoute(builder: (_) => KesiswaanReportForm(api: widget.api)),
    );
    if (saved == true) setState(() => _revision++);
  }

  Future<void> _review(Map<String, dynamic> report) async {
    final id = report['id'];
    if (id == null) return;
    var note = '';
    final status = await showDialog<String>(
      context: context,
      builder: (dialog) => SchoolDialog(
        title: Text('Laporan #$id'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              KesiswaanDetailRow(
                'Siswa',
                '${report['siswa'] ?? '-'}',
                icon: Icons.person_outline,
              ),
              KesiswaanDetailRow(
                'Kategori',
                '${report['kategori'] ?? '-'}',
                icon: Icons.category_outlined,
              ),
              KesiswaanDetailRow(
                'Pelapor',
                '${report['pelapor'] ?? '-'}',
                icon: Icons.badge_outlined,
              ),
              KesiswaanDetailRow(
                'Kejadian',
                '${report['uraian'] ?? '-'}',
                icon: Icons.notes_outlined,
              ),
              SchoolStatus(report['status_verifikasi']),
              if (report['status_verifikasi'] == 'MENUNGGU')
                TextField(
                  onChanged: (value) => note = value,
                  maxLines: 3,
                  maxLength: 2000,
                  decoration: const InputDecoration(
                    labelText: 'Catatan keputusan *',
                  ),
                ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialog),
            child: const Text('Batal'),
          ),
          if (report['status_verifikasi'] == 'MENUNGGU') ...[
            TextButton(
              onPressed: () {
                if (note.trim().isNotEmpty) Navigator.pop(dialog, 'DITOLAK');
              },
              child: const Text('Tolak'),
            ),
            FilledButton(
              onPressed: () {
                if (note.trim().isNotEmpty) {
                  Navigator.pop(dialog, 'TERVERIFIKASI');
                }
              },
              child: const Text('Verifikasi'),
            ),
          ],
        ],
      ),
    );
    if (status == null || !mounted) return;
    try {
      await widget.api.send(
        '/kesiswaan-mobile/reports/$id/verify',
        body: {'status_verifikasi': status, 'catatan': note.trim()},
      );
      setState(() => _revision++);
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('$error')));
      }
    }
  }

  @override
  Widget build(BuildContext context) => Column(
    children: [
      Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 620),
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 14, 16, 0),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                SchoolContextHeader(
                  title: 'Pelanggaran siswa',
                  subtitle:
                      'Tinjau laporan dan usulan tindak lanjut yang masuk.',
                  icon: Icons.report_outlined,
                  trailing: _reports
                      ? FilledButton.icon(
                          onPressed: _create,
                          icon: const Icon(Icons.add),
                          label: const Text('Catat laporan'),
                        )
                      : null,
                ),
                const SizedBox(height: 14),
                Wrap(
                  spacing: 8,
                  children: [
                    ChoiceChip(
                      label: const Text('Laporan'),
                      selected: _reports,
                      onSelected: (_) => setState(() => _reports = true),
                    ),
                    ChoiceChip(
                      label: const Text('Usulan tindak lanjut'),
                      selected: !_reports,
                      onSelected: (_) => setState(() => _reports = false),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
      Expanded(
        child: _reports
            ? _KesiswaanList(
                api: widget.api,
                path: '/kesiswaan-mobile/reports',
                empty: 'Belum ada laporan pelanggaran.',
                heading: 'Laporan masuk',
                icon: Icons.report_outlined,
                title: (item) =>
                    '${item['siswa'] ?? '-'} · ${item['kategori'] ?? '-'}',
                detail: (item) => '${item['waktu_kejadian'] ?? ''}',
                onTap: _review,
                refresh: _revision,
              )
            : KesiswaanProposals(api: widget.api),
      ),
    ],
  );
}

class _KesiswaanAchievements extends StatefulWidget {
  const _KesiswaanAchievements({required this.api});
  final AuthApi api;
  @override
  State<_KesiswaanAchievements> createState() => _KesiswaanAchievementsState();
}

class _KesiswaanAchievementsState extends State<_KesiswaanAchievements> {
  bool _submissions = true;
  @override
  Widget build(BuildContext context) => Column(
    children: [
      Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 620),
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 14, 16, 0),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const SchoolContextHeader(
                  title: 'Prestasi siswa',
                  subtitle:
                      'Tinjau pengajuan dan lihat prestasi yang tercatat.',
                  icon: Icons.emoji_events_outlined,
                ),
                const SizedBox(height: 14),
                Wrap(
                  spacing: 8,
                  children: [
                    ChoiceChip(
                      label: const Text('Pengajuan'),
                      selected: _submissions,
                      onSelected: (_) => setState(() => _submissions = true),
                    ),
                    ChoiceChip(
                      label: const Text('Prestasi resmi'),
                      selected: !_submissions,
                      onSelected: (_) => setState(() => _submissions = false),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
      Expanded(
        child: _submissions
            ? KesiswaanAchievementSubmissions(api: widget.api)
            : _KesiswaanList(
                api: widget.api,
                path: '/kesiswaan-mobile/achievements',
                empty: 'Belum ada prestasi resmi.',
                heading: 'Prestasi tercatat',
                icon: Icons.workspace_premium_outlined,
                title: (item) => '${item['judul'] ?? '-'}',
                detail: (item) =>
                    '${item['tingkat_prestasi'] ?? '-'} · ${item['tanggal'] ?? ''}',
              ),
      ),
    ],
  );
}
