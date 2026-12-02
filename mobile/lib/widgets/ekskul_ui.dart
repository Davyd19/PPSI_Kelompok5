import 'package:flutter/material.dart';
import '../network/auth_api.dart';
import '../theme.dart';
import 'school_ui.dart';

/// Jenis isian pada formulir ekskul. Tanggal dan jam tetap bisa diketik, ditambah pemilih.
enum EkskulFieldKind { text, date, time }

/// Pesan kesalahan formulir yang ditampilkan apa adanya.
class EkskulFormError implements Exception {
  const EkskulFormError(this.message);
  final String message;
  @override
  String toString() => message;
}

String _two(int v) => v.toString().padLeft(2, '0');

/// Merapikan jam yang diketik menjadi HH:MM. "15" → 15:00, "15.30"/"15,30"/"1530" → 15:30,
/// "15.3" → 15:30 (satu digit menit dibaca puluhan, seperti penulisan jam). Null bila tidak valid.
String? normalizeTime(String input) {
  var s = input.trim().replaceAll(RegExp(r'[.,;\s]+'), ':');
  if (RegExp(r'^\d{3,4}$').hasMatch(s)) {
    s = '${s.substring(0, s.length - 2)}:${s.substring(s.length - 2)}';
  }
  final m = RegExp(r'^(\d{1,2})(?::(\d{1,2}))?(?::\d{1,2})?$').firstMatch(s);
  if (m == null) return null;
  final hour = int.parse(m.group(1)!);
  final rawMinute = m.group(2);
  final minute = rawMinute == null
      ? 0
      : rawMinute.length == 1
      ? int.parse(rawMinute) * 10
      : int.parse(rawMinute);
  if (hour > 23 || minute > 59) return null;
  return '${_two(hour)}:${_two(minute)}';
}

/// Merapikan tanggal menjadi YYYY-MM-DD. Menerima 2026-11-30, 30/11/2026, 30-11-2026, 30.11.2026.
String? normalizeDate(String input) {
  final s = input.trim();
  int? y, mo, d;
  var m = RegExp(r'^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$').firstMatch(s);
  if (m != null) {
    y = int.parse(m.group(1)!);
    mo = int.parse(m.group(2)!);
    d = int.parse(m.group(3)!);
  } else {
    m = RegExp(r'^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$').firstMatch(s);
    if (m == null) return null;
    d = int.parse(m.group(1)!);
    mo = int.parse(m.group(2)!);
    y = int.parse(m.group(3)!);
  }
  final date = DateTime(y, mo, d);
  if (date.year != y || date.month != mo || date.day != d) return null;
  return '$y-${_two(mo)}-${_two(d)}';
}

/// Isian tanggal/jam: bisa diketik, ada tombol pemilih, dan dirapikan saat fokus berpindah.
class EkskulDateTimeField extends StatelessWidget {
  const EkskulDateTimeField({
    super.key,
    required this.controller,
    required this.kind,
    required this.label,
    this.enabled = true,
    this.onChanged,
  });

  final TextEditingController controller;
  final EkskulFieldKind kind;
  final String label;
  final bool enabled;
  final VoidCallback? onChanged;

  bool get _isTime => kind == EkskulFieldKind.time;

  void _tidy() {
    final value = _isTime
        ? normalizeTime(controller.text)
        : normalizeDate(controller.text);
    if (value != null && value != controller.text) {
      controller.text = value;
      onChanged?.call();
    }
  }

  Future<void> _pick(BuildContext context) async {
    if (_isTime) {
      final current = normalizeTime(controller.text) ?? '15:00';
      final picked = await showTimePicker(
        context: context,
        initialTime: TimeOfDay(
          hour: int.parse(current.substring(0, 2)),
          minute: int.parse(current.substring(3)),
        ),
        helpText: label,
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(context).copyWith(alwaysUse24HourFormat: true),
          child: child!,
        ),
      );
      if (picked != null) {
        controller.text = '${_two(picked.hour)}:${_two(picked.minute)}';
        onChanged?.call();
      }
      return;
    }
    final now = DateTime.now();
    final current = normalizeDate(controller.text);
    final initial = current == null ? now : DateTime.parse(current);
    final first = DateTime(now.year - 2), last = DateTime(now.year + 2, 12, 31);
    final picked = await showDatePicker(
      context: context,
      initialDate: initial.isBefore(first) || initial.isAfter(last)
          ? now
          : initial,
      firstDate: first,
      lastDate: last,
      helpText: label,
    );
    if (picked != null) {
      controller.text =
          '${picked.year}-${_two(picked.month)}-${_two(picked.day)}';
      onChanged?.call();
    }
  }

  @override
  Widget build(BuildContext context) => Focus(
    onFocusChange: (focused) {
      if (!focused) _tidy();
    },
    child: TextField(
      controller: controller,
      enabled: enabled,
      keyboardType: TextInputType.datetime,
      onChanged: (_) => onChanged?.call(),
      onSubmitted: (_) => _tidy(),
      decoration: InputDecoration(
        labelText: label,
        hintText: _isTime ? 'Contoh: 15:00 atau 15.30' : 'Contoh: 30/11/2026',
        suffixIcon: IconButton(
          tooltip: _isTime ? 'Pilih jam' : 'Pilih tanggal',
          icon: Icon(
            _isTime ? Icons.schedule_rounded : Icons.calendar_month_rounded,
          ),
          onPressed: enabled ? () => _pick(context) : null,
        ),
      ),
    ),
  );
}

/// Menjalankan aksi ke API dan menampilkan pesan hasilnya; mengembalikan true bila berhasil.
Future<bool> runEkskulAction(
  BuildContext context,
  Future<dynamic> Function() run, {
  String? ok,
  VoidCallback? onDenied,
}) async {
  final messenger = ScaffoldMessenger.of(context);
  try {
    await run();
    if (ok != null) messenger.showSnackBar(SnackBar(content: Text(ok)));
    return true;
  } catch (error) {
    if (error is AuthError && error.status == 403) onDenied?.call();
    messenger.showSnackBar(SnackBar(content: Text(error.toString())));
    return false;
  }
}

/// Memuat data async dengan state loading/error dan tombol coba lagi.
class EkskulAsync extends StatefulWidget {
  const EkskulAsync({super.key, required this.load, required this.builder});
  final Future<dynamic> Function() load;
  final Widget Function(
    BuildContext context,
    dynamic data,
    Future<void> Function() reload,
  )
  builder;
  @override
  State<EkskulAsync> createState() => EkskulAsyncState();
}

class EkskulAsyncState extends State<EkskulAsync> {
  late Future<dynamic> _future = widget.load();

  Future<void> _reload() async {
    final next = widget.load();
    if (!mounted) return;
    setState(() {
      _future = next;
    });
    try {
      await next;
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) => FutureBuilder<dynamic>(
    future: _future,
    builder: (context, snapshot) {
      if (snapshot.connectionState != ConnectionState.done) {
        return const SchoolLoading();
      }
      if (snapshot.hasError) {
        return Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(snapshot.error.toString(), textAlign: TextAlign.center),
                const SizedBox(height: 12),
                OutlinedButton(
                  onPressed: _reload,
                  child: const Text('Coba lagi'),
                ),
              ],
            ),
          ),
        );
      }
      return widget.builder(context, snapshot.data, _reload);
    },
  );
}

Future<bool> confirmEkskulAction(
  BuildContext context,
  String title,
  String message,
) async =>
    await showDialog<bool>(
      context: context,
      builder: (dialogContext) => SchoolDialog(
        title: Text(title),
        content: Text(message),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext, false),
            child: const Text('Batal'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(dialogContext, true),
            child: const Text('Lanjutkan'),
          ),
        ],
      ),
    ) ??
    false;

class _FormDialog extends StatefulWidget {
  const _FormDialog({
    required this.title,
    required this.labels,
    this.initial = const [],
    this.optional = const {},
    this.action = 'Simpan',
    this.onSave,
    this.fullPage = false,
    this.kinds = const {},
  });
  final String title, action;
  final List<String> labels, initial;
  final Set<int> optional;
  final Map<int, EkskulFieldKind> kinds;
  final Future<void> Function(List<String>)? onSave;
  final bool fullPage;
  @override
  State<_FormDialog> createState() => _FormDialogState();
}

class _FormDialogState extends State<_FormDialog> {
  late final _controllers = [
    for (var i = 0; i < widget.labels.length; i++)
      TextEditingController(
        text: i < widget.initial.length ? widget.initial[i] : '',
      ),
  ];
  bool _busy = false;
  String? _error;
  bool get _dirty => List.generate(
    _controllers.length,
    (i) =>
        _controllers[i].text !=
        (i < widget.initial.length ? widget.initial[i] : ''),
  ).any((v) => v);
  @override
  void dispose() {
    for (final c in _controllers) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _close() async {
    if (_busy) return;
    if (_dirty &&
        !await confirmEkskulAction(
          context,
          'Buang perubahan?',
          'Isian belum disimpan. Buang perubahan dan kembali?',
        )) {
      return;
    }
    if (mounted) Navigator.pop(context);
  }

  Future<void> _save() async {
    if (_busy) return;
    final values = _controllers.map((c) => c.text.trim()).toList();
    for (var i = 0; i < values.length; i++) {
      if (values[i].isEmpty && !widget.optional.contains(i)) {
        setState(() => _error = '${widget.labels[i]} wajib diisi.');
        return;
      }
      final kind = widget.kinds[i] ?? EkskulFieldKind.text;
      if (values[i].isEmpty || kind == EkskulFieldKind.text) continue;
      final tidy = kind == EkskulFieldKind.time
          ? normalizeTime(values[i])
          : normalizeDate(values[i]);
      if (tidy == null) {
        setState(
          () => _error = kind == EkskulFieldKind.time
              ? '${widget.labels[i]} tidak valid. Contoh: 15:00 atau 15.30.'
              : '${widget.labels[i]} tidak valid. Contoh: 30/11/2026.',
        );
        return;
      }
      values[i] = tidy;
      _controllers[i].text = tidy;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await widget.onSave?.call(values);
      if (mounted) Navigator.pop(context, values);
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final fields = Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (var i = 0; i < widget.labels.length; i++)
          Padding(
            padding: const EdgeInsets.only(bottom: 16),
            child:
                (widget.kinds[i] ?? EkskulFieldKind.text) ==
                    EkskulFieldKind.text
                ? TextField(
                    controller: _controllers[i],
                    enabled: !_busy,
                    onChanged: (_) => setState(() {}),
                    decoration: InputDecoration(labelText: widget.labels[i]),
                  )
                : EkskulDateTimeField(
                    controller: _controllers[i],
                    kind: widget.kinds[i]!,
                    label: widget.labels[i],
                    enabled: !_busy,
                    onChanged: () => setState(() {}),
                  ),
          ),
        if (_error != null)
          Text(_error!, style: const TextStyle(color: danger)),
      ],
    );
    final actions = [
      TextButton(onPressed: _busy ? null : _close, child: const Text('Batal')),
      FilledButton(
        onPressed: _busy ? null : _save,
        child: Text(_busy ? 'Menyimpan…' : widget.action),
      ),
    ];
    return PopScope(
      canPop: !_dirty && !_busy,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _close();
      },
      child: widget.fullPage
          ? Scaffold(
              appBar: AppBar(
                title: Text(widget.title),
                leading: IconButton(
                  onPressed: _close,
                  icon: const Icon(Icons.arrow_back),
                ),
              ),
              body: SafeArea(
                child: ListView(
                  padding: const EdgeInsets.all(16),
                  children: [
                    SchoolCard(child: fields),
                    const SizedBox(height: 16),
                    Wrap(
                      alignment: WrapAlignment.end,
                      spacing: 8,
                      children: actions,
                    ),
                  ],
                ),
              ),
            )
          : SchoolDialog(
              title: Text(widget.title),
              content: SingleChildScrollView(child: fields),
              actions: actions,
            ),
    );
  }
}

Future<List<String>?> showEkskulForm(
  BuildContext context,
  String title,
  List<String> labels, {
  List<String> initial = const [],
  Set<int> optional = const {},
  String action = 'Simpan',
  Future<void> Function(List<String>)? onSave,
  Map<int, EkskulFieldKind> kinds = const {},
}) {
  final form = _FormDialog(
    title: title,
    labels: labels,
    initial: initial,
    optional: optional,
    action: action,
    onSave: onSave,
    kinds: kinds,
    fullPage: labels.length > 3,
  );
  return labels.length > 3
      ? Navigator.of(
          context,
        ).push<List<String>>(MaterialPageRoute(builder: (_) => form))
      : showDialog<List<String>>(
          context: context,
          barrierDismissible: false,
          builder: (_) => form,
        );
}
