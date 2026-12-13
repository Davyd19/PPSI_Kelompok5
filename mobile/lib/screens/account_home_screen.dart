import 'dart:async';

import '../widgets/account_avatar.dart';
import '../widgets/school_ui.dart';
import 'package:flutter/material.dart';

import '../network/auth_api.dart';
import '../services/urgent_notification_service.dart';
import 'teacher/teacher_workspace.dart';
import 'kesiswaan/kesiswaan_workspace.dart';
import '../theme.dart';
import '../widgets/shared.dart';
import '../widgets/urgent_notification_dialog.dart';
import 'account_dashboard.dart';
import 'badge_collection.dart';
import 'parent/parent_achievements_badges_screen.dart';
import 'parent/parent_attendance_screen.dart';
import 'parent/parent_counseling_screen.dart';
import 'parent/parent_notifications_screen.dart';
import 'profile_view.dart';
import 'student/extracurricular_list_screen.dart';
import '../widgets/notification_bell.dart';
import 'student/attendance_history_screen.dart';
import 'student/notification_detail_screen.dart';
import 'student/scan_qr_screen.dart';
import 'student/notifications_screen.dart';

enum _Tab {
  home('Beranda', Icons.grid_view),
  history('Riwayat', Icons.history),
  badge('Badge', Icons.workspace_premium_outlined),
  notification('Notifikasi', Icons.notifications_none_outlined),
  attendance('Presensi', Icons.fact_check_outlined, 'Presensi'),
  achievement('Prestasi', Icons.emoji_events_outlined, 'Prestasi Anak'),
  counseling('Konseling', Icons.support_agent_outlined, 'Konseling'),
  activities('Ekskul', Icons.groups_outlined),
  profile('Profil', Icons.person_outline);

  const _Tab(this.label, this.icon, [this.feature]);
  final String label;
  final IconData icon;
  final String? feature;
}

// Satu beranda per akun. Guru mendapat semua fitur penugasannya sekaligus, tanpa memilih peran.
List<_Tab> _tabsFor(List<String> roles) => [
  _Tab.home,
  if (roles.contains('SISWA')) ...[
    _Tab.history,
    _Tab.activities,
    _Tab.badge,
  ] else if (roles.contains('ORANG_TUA')) ...[
    _Tab.attendance,
    _Tab.achievement,
    _Tab.counseling,
  ],
  _Tab.profile,
];

class AccountHomeScreen extends StatefulWidget {
  const AccountHomeScreen({
    super.key,
    required this.api,
    required this.profile,
    required this.onLogout,
    this.seenStorage,
    this.pollInterval = const Duration(seconds: 30),
  });

  final AuthApi api;
  final AccountProfile profile;
  final UrgentSeenStorage? seenStorage;
  final Duration pollInterval;
  String get role =>
      (profile.primaryRole != null &&
              profile.roles.contains(profile.primaryRole)
          ? profile.primaryRole
          : null) ??
      (isStaff(profile.roles) ? 'GURU' : profile.roles.first);
  final Future<void> Function() onLogout;

  @override
  State<AccountHomeScreen> createState() => _AccountHomeScreenState();
}

class _AccountHomeScreenState extends State<AccountHomeScreen>
    with WidgetsBindingObserver {
  _Tab _active = _Tab.home;
  bool _busy = false;
  Timer? _urgentTimer;
  bool _checkingUrgent = false;
  bool _dialogOpen = false;
  int _bellVersion = 0;
  int? _selectedParentChildId;
  final _nativeBridge = const NativeUrgentNotificationBridge();
  late final UrgentSeenStorage _seenStorage =
      widget.seenStorage ?? SecureUrgentSeenStorage();

  bool get _supportsUrgentNotifications =>
      widget.role == 'SISWA' || widget.role == 'ORANG_TUA';

  String get _accountSeenKey => '${widget.role}:${widget.profile.identity}';

  @override
  void initState() {
    super.initState();
    if (_supportsUrgentNotifications) {
      WidgetsBinding.instance.addObserver(this);
      _nativeBridge.initialize(
        onTap: (id) => unawaited(_openNotificationDetail(id)),
      );
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) unawaited(_checkUrgentNotifications());
      });
      _urgentTimer = Timer.periodic(widget.pollInterval, (_) {
        if (mounted) unawaited(_checkUrgentNotifications());
      });
    }
  }

  @override
  void dispose() {
    _urgentTimer?.cancel();
    if (_supportsUrgentNotifications) {
      WidgetsBinding.instance.removeObserver(this);
      _nativeBridge.dispose();
    }
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed &&
        mounted &&
        _supportsUrgentNotifications) {
      unawaited(_checkUrgentNotifications());
    }
  }

  Future<void> _openNotificationDetail(int id, {int? childId}) async {
    if (!mounted) return;
    await _seenStorage.markSeenIds(_accountSeenKey, [id]);
    if (!mounted) return;
    final isParent = widget.role == 'ORANG_TUA';
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => isParent
            ? ParentNotificationDetailScreen(
                api: widget.api,
                notificationId: id,
                childId: childId,
              )
            : NotificationDetailScreen(api: widget.api, notificationId: id),
      ),
    );
    if (mounted) setState(() => _bellVersion++);
  }

  Future<void> _checkUrgentNotifications() async {
    if (!mounted ||
        !_supportsUrgentNotifications ||
        _checkingUrgent ||
        _dialogOpen) {
      return;
    }
    _checkingUrgent = true;
    try {
      final isParent = widget.role == 'ORANG_TUA';
      final res = isParent
          ? await widget.api.parentNotifications()
          : await widget.api.studentNotifications();
      if (!mounted) return;

      final groups = (res['groups'] as List?) ?? const [];
      final urgentUnread = <Map<String, dynamic>>[];
      for (final group in groups) {
        if (group is! Map) continue;
        final items = (group['items'] as List?) ?? const [];
        for (final raw in items) {
          if (raw is! Map) continue;
          final item = Map<String, dynamic>.from(raw);
          final id = int.tryParse(item['id']?.toString() ?? '');
          if (id == null || id <= 0) continue;
          if (item['unread'] == true &&
              isUrgentNotificationItem(item, isParent: isParent)) {
            urgentUnread.add({...item, 'id': id});
          }
        }
      }
      if (urgentUnread.isEmpty) return;

      final seenIds = await _seenStorage.readSeenIds(_accountSeenKey);
      if (!mounted) return;

      final unseen = urgentUnread
          .where((it) => !seenIds.contains(it['id'] as int))
          .toList();
      if (unseen.isEmpty) return;

      await _seenStorage.markSeenIds(
        _accountSeenKey,
        unseen.map((it) => it['id'] as int),
      );
      if (!mounted) return;

      setState(() => _bellVersion++);

      for (final it in unseen.take(3)) {
        final childName = it['child_name']?.toString();
        final rawTitle = (it['title'] ?? 'Pemberitahuan Penting').toString();
        final osTitle = isParent && childName != null && childName.isNotEmpty
            ? '[$childName] $rawTitle'
            : rawTitle;
        final osBody = (it['description'] ?? it['isi'] ?? '').toString();
        unawaited(
          _nativeBridge.showSystemNotification(
            id: it['id'] as int,
            title: osTitle,
            body: osBody,
          ),
        );
      }

      if (!mounted || _dialogOpen) return;
      _dialogOpen = true;
      UrgentDialogAction? action;
      try {
        action = await showUrgentNotificationDialog(
          context: context,
          items: unseen,
          isParent: isParent,
        );
      } finally {
        _dialogOpen = false;
      }

      if (!mounted || action == null) return;
      switch (action) {
        case OpenUrgentDetail(:final notificationId, :final childId):
          await _openNotificationDetail(notificationId, childId: childId);
        case OpenUrgentInbox():
          _navigate(_Tab.notification);
      }
    } catch (_) {
      // Abaikan kegagalan jaringan latar belakang agar pengguna tidak terganggu error palsu.
    } finally {
      _checkingUrgent = false;
    }
  }

  void _navigate(_Tab tab) {
    if (widget.role == 'ORANG_TUA' &&
        (tab == _Tab.attendance ||
            tab == _Tab.achievement ||
            tab == _Tab.counseling)) {
      setState(() => _active = tab);
      return;
    }
    if (tab.feature case final feature?) {
      showUnavailable(context, feature);
      return;
    }
    setState(() => _active = tab);
  }

  Future<void> _run(Future<void> Function() callback) async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      await callback();
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(error.toString())));
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (widget.role == 'GURU' || widget.role == 'GURU_BK') {
      return TeacherWorkspace(
        api: widget.api,
        profile: widget.profile,
        onLogout: widget.onLogout,
      );
    }
    if (widget.role == 'KESISWAAN') {
      return KesiswaanWorkspace(
        api: widget.api,
        profile: widget.profile,
        onLogout: widget.onLogout,
      );
    }
    final roles = widget.profile.roles;
    final tabs = _tabsFor(roles);
    final staff = isStaff(roles);
    final role = staff
        ? [
            'Guru',
            ...assignmentsOf(roles).map((r) => roleNames[r] ?? r),
          ].join(', ')
        : roleNames[roles.first] ?? roles.first;
    final title = switch (_active) {
      _Tab.history => 'Riwayat Presensi',
      _Tab.activities => 'Ekstrakurikuler',
      _Tab.attendance => 'Kehadiran Anak',
      _Tab.achievement => 'Prestasi & Badge',
      _Tab.counseling => 'Konseling Anak',
      _Tab.badge => 'Koleksi Badge',
      _Tab.notification => 'Notifikasi',
      _Tab.profile => 'Profil',
      _ => staff ? 'Beranda Guru' : 'Beranda $role',
    };
    final initials = widget.profile.name
        .split(RegExp(r'\s+'))
        .where((w) => w.isNotEmpty)
        .take(2)
        .map((w) => w[0].toUpperCase())
        .join();

    // Aksen warna mengikuti jenis akun, setara dengan warna aksen portal web.
    return PortalTone.forRoles(
      roles,
      child: Builder(
        builder: (context) {
          final tone = PortalTone.of(context);
          return _scaffold(context, tone, tabs, title, role, initials);
        },
      ),
    );
  }

  Widget _scaffold(
    BuildContext context,
    PortalTone tone,
    List<_Tab> tabs,
    String title,
    String role,
    String initials,
  ) {
    return PopScope(
      canPop: _active == _Tab.home,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) {
          setState(() => _active = _Tab.home);
        }
      },
      child: Scaffold(
        appBar: AppBar(
          leading: _active != _Tab.home
              ? IconButton(
                  tooltip: 'Kembali ke Beranda',
                  icon: const Icon(Icons.arrow_back),
                  onPressed: () => _navigate(_Tab.home),
                )
              : null,
          titleSpacing: _active != _Tab.home ? 0 : 16,
          title: SchoolPageTitle(
            title: title,
            accent: tone.color,
            showMark: true,
          ),
          actions: [
            if ((widget.role == 'SISWA' || widget.role == 'ORANG_TUA') &&
                _active != _Tab.notification)
              NotificationBell(
                key: ValueKey('${_active.name}:$_bellVersion'),
                load: widget.role == 'ORANG_TUA'
                    ? widget.api.parentNotifications
                    : widget.api.studentNotifications,
                onPressed: () => _navigate(_Tab.notification),
              ),
            if (_active != _Tab.profile)
              IconButton(
                tooltip: 'Buka profil',
                onPressed: () => _navigate(_Tab.profile),
                icon: widget.role == 'SISWA'
                    ? Container(
                        padding: const EdgeInsets.all(2),
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          border: Border.all(color: line, width: 1.5),
                        ),
                        child: AccountAvatar(api: widget.api, radius: 14),
                      )
                    : AccountAvatar(api: widget.api, initials: initials),
              ),
          ],
        ),
        body: SafeArea(
          top: false,
          bottom: false,
          // Pergantian tab memudar dan naik sedikit agar terasa halus.
          child: AnimatedSwitcher(
            duration: motionBase,
            switchInCurve: motionCurve,
            switchOutCurve: Curves.easeIn,
            transitionBuilder: (child, animation) => FadeTransition(
              opacity: animation,
              child: SlideTransition(
                position: Tween(
                  begin: const Offset(0, .02),
                  end: Offset.zero,
                ).animate(animation),
                child: child,
              ),
            ),
            child: KeyedSubtree(key: ValueKey(_active), child: _body(context)),
          ),
        ),
        bottomNavigationBar: tabs.contains(_active)
            ? NavigationBar(
                // Menu aktif: pil navy dengan ikon putih agar jelas berbeda.
                indicatorColor: brandMid,
                selectedIndex: tabs.indexOf(_active).clamp(0, tabs.length - 1),
                labelBehavior: MediaQuery.textScalerOf(context).scale(12) > 17
                    ? NavigationDestinationLabelBehavior.onlyShowSelected
                    : NavigationDestinationLabelBehavior.alwaysShow,
                onDestinationSelected: (index) => _navigate(tabs[index]),
                destinations: [
                  for (final tab in tabs)
                    NavigationDestination(
                      icon: Icon(tab.icon, color: muted),
                      selectedIcon: Icon(tab.icon, color: Colors.white),
                      label: tab.label,
                    ),
                ],
              )
            : null,
      ),
    );
  }

  // Isi tiap tab: layar siswa & orang tua dan TeacherHome dari tim, profil baru, dan scan QR sekolah.
  Widget _body(BuildContext context) => switch (_active) {
    _Tab.activities => ExtracurricularListScreen(
      api: widget.api,
      embedded: true,
    ),
    _Tab.history => AttendanceHistoryScreen(
      api: widget.api,
      onBack: () => _navigate(_Tab.home),
    ),
    _Tab.attendance when widget.role == 'ORANG_TUA' => ParentAttendanceScreen(
      api: widget.api,
      childId: _selectedParentChildId,
      onBack: () => _navigate(_Tab.home),
    ),
    _Tab.achievement when widget.role == 'ORANG_TUA' =>
      ParentAchievementsBadgesScreen(
        api: widget.api,
        childId: _selectedParentChildId,
        onBack: () => _navigate(_Tab.home),
      ),
    _Tab.counseling when widget.role == 'ORANG_TUA' => ParentCounselingScreen(
      api: widget.api,
      childId: _selectedParentChildId,
      onBack: () => _navigate(_Tab.home),
    ),
    _Tab.badge => BadgeCollection(load: widget.api.badges),
    _Tab.notification when widget.role == 'ORANG_TUA' =>
      ParentNotificationsScreen(
        api: widget.api,
        onBack: () => _navigate(_Tab.home),
      ),
    _Tab.notification => NotificationsScreen(
      api: widget.api,
      onBack: () => _navigate(_Tab.home),
    ),
    _Tab.profile => ProfileView(
      api: widget.api,
      profile: widget.profile,
      busy: _busy,
      onLogout: () => _run(widget.onLogout),
    ),
    _ => AccountDashboard(
      api: widget.api,
      name: widget.profile.name,
      roles: widget.profile.roles,
      onBadges: () => _navigate(_Tab.badge),
      onProfile: () => _navigate(_Tab.profile),
      onNotifications: () => _navigate(_Tab.notification),
      onHistory: () => _navigate(_Tab.history),
      onAttendance: () => _navigate(_Tab.attendance),
      onAchievements: () => _navigate(_Tab.achievement),
      onCounseling: () => _navigate(_Tab.counseling),
      selectedParentChildId: _selectedParentChildId,
      onParentChildSelected: (childId) {
        if (_selectedParentChildId != childId) {
          setState(() => _selectedParentChildId = childId);
        }
      },
      onPembina: () => showUnavailable(context, 'Ekskul Binaan'),
      // Tombol "Scan Presensi Sekolah": pindai QR yang ditampilkan pembina.
      onScanQr: () async {
        final recorded = await Navigator.of(context).push<bool>(
          MaterialPageRoute(builder: (_) => ScanQrScreen(api: widget.api)),
        );
        if (mounted && recorded == true) _navigate(_Tab.history);
      },
    ),
  };
}
