import 'package:flutter/material.dart';
import '../network/auth_api.dart';
import 'school_ui.dart';

class ZuhurDeclaration extends StatefulWidget {
  const ZuhurDeclaration({
    super.key,
    required this.api,
    required this.onRecorded,
  });
  final AuthApi api;
  final VoidCallback onRecorded;
  @override
  State<ZuhurDeclaration> createState() => _ZuhurDeclarationState();
}

class _ZuhurDeclarationState extends State<ZuhurDeclaration> {
  late Future<Map<String, dynamic>> _data = widget.api.studentZuhur();
  bool _busy = false;
  Future<void> _declare(int id) async {
    final yes = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Nyatakan Berhalangan?'),
        content: const Text(
          'Pernyataan ini mencatat status Berhalangan untuk sesi Salat Zuhur hari ini. Jika perlu koreksi setelahnya, hubungi guru.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Batal'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Ya, berhalangan'),
          ),
        ],
      ),
    );
    if (yes != true || !mounted || _busy) return;
    setState(() => _busy = true);
    try {
      await widget.api.declareZuhurExcused(id);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Status Berhalangan berhasil dicatat.')),
      );
      widget.onRecorded();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(e.toString())));
      }
    } finally {
      if (mounted) {
        setState(() {
          _busy = false;
          _data = widget.api.studentZuhur();
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) => FutureBuilder<Map<String, dynamic>>(
    future: _data,
    builder: (context, snapshot) {
      if (snapshot.hasError) {
        return SchoolCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('Informasi sesi Zuhur belum dapat dimuat.'),
              TextButton(
                onPressed: () {
                  setState(() {
                    _data = widget.api.studentZuhur();
                  });
                },
                child: const Text('Coba lagi'),
              ),
            ],
          ),
        );
      }
      final data = snapshot.data;
      if (data?['can_declare'] != true) return const SizedBox.shrink();
      return Padding(
        padding: const EdgeInsets.only(bottom: 16),
        child: SchoolCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'Salat Zuhur',
                style: TextStyle(fontWeight: FontWeight.bold),
              ),
              const SizedBox(height: 8),
              const Text(
                'Sedang berhalangan? Anda dapat mencatat pernyataan untuk sesi hari ini.',
              ),
              const SizedBox(height: 12),
              OutlinedButton(
                onPressed: _busy
                    ? null
                    : () => _declare((data!['session_id'] as num).toInt()),
                child: Text(_busy ? 'Menyimpan…' : 'Nyatakan Berhalangan'),
              ),
            ],
          ),
        ),
      );
    },
  );
}
