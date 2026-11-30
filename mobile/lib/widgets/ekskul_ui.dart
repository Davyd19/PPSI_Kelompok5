import 'package:flutter/material.dart';
import '../network/auth_api.dart';
import '../theme.dart';
import 'school_ui.dart';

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
  });
  final String title, action;
  final List<String> labels, initial;
  final Set<int> optional;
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
            child: TextField(
              controller: _controllers[i],
              enabled: !_busy,
              onChanged: (_) => setState(() {}),
              decoration: InputDecoration(labelText: widget.labels[i]),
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
}) {
  final form = _FormDialog(
    title: title,
    labels: labels,
    initial: initial,
    optional: optional,
    action: action,
    onSave: onSave,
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
