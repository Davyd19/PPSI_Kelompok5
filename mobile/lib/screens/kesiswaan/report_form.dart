import 'package:flutter/material.dart';
import '../../network/auth_api.dart';
import '../../theme.dart';
import '../../widgets/school_ui.dart';

class KesiswaanReportForm extends StatefulWidget {
  const KesiswaanReportForm({super.key, required this.api});
  final AuthApi api;
  @override
  State<KesiswaanReportForm> createState() => _KesiswaanReportFormState();
}

class _KesiswaanReportFormState extends State<KesiswaanReportForm> {
  final _query = TextEditingController();
  final _place = TextEditingController();
  final _description = TextEditingController();
  List<dynamic> _students = [], _categories = [];
  int? _student, _category;
  late DateTime _whenWib;
  bool _busy = false;
  String? _error;
  Map<String, String> _errors = {};

  @override
  void initState() {
    super.initState();
    _whenWib = _wibWall();
    _lookup();
  }

  @override
  void dispose() {
    _query.dispose();
    _place.dispose();
    _description.dispose();
    super.dispose();
  }

  Future<void> _lookup() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final data = Map<String, dynamic>.from(
        await widget.api.send(
              '/kesiswaan-mobile/lookups?q=${Uri.encodeQueryComponent(_query.text.trim())}',
            )
            as Map,
      );
      if (mounted) {
        setState(() {
          _students = List<dynamic>.from(data['students'] as List? ?? []);
          _categories = List<dynamic>.from(
            data['categories'] as List? ?? [],
          ).where((item) => item is Map && item['status'] == 'AKTIF').toList();
          if (!_students.any((item) => item['id'] == _student)) _student = null;
          if (!_categories.any((item) => item['id'] == _category)) {
            _category = null;
          }
        });
      }
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  String _whenIso() {
    final now = _whenWib;
    String two(int number) => number.toString().padLeft(2, '0');
    return '${now.year}-${two(now.month)}-${two(now.day)}T${two(now.hour)}:${two(now.minute)}:00+07:00';
  }

  static DateTime _wibWall() {
    final wall = DateTime.now().toUtc().add(const Duration(hours: 7));
    return DateTime(wall.year, wall.month, wall.day, wall.hour, wall.minute);
  }

  Future<void> _pickWhen() async {
    final latest = _wibWall();
    final date = await showDatePicker(
      context: context,
      initialDate: _whenWib,
      firstDate: DateTime(2020),
      lastDate: latest,
    );
    if (date == null || !mounted) return;
    final time = await showTimePicker(
      context: context,
      initialTime: TimeOfDay(hour: _whenWib.hour, minute: _whenWib.minute),
    );
    if (time == null || !mounted) return;
    final chosen = DateTime(
      date.year,
      date.month,
      date.day,
      time.hour,
      time.minute,
    );
    if (chosen.isAfter(latest)) {
      setState(() => _error = 'Waktu kejadian tidak boleh di masa depan.');
      return;
    }
    setState(() {
      _whenWib = chosen;
      _error = null;
    });
  }

  Future<void> _save() async {
    if (_busy) return;
    final errors = <String, String>{
      if (_student == null) 'student': 'Pilih siswa yang dilaporkan.',
      if (_category == null) 'category': 'Pilih kategori pelanggaran.',
      if (_description.text.trim().isEmpty)
        'description': 'Isi uraian kejadian.',
    };
    setState(() => _errors = errors);
    if (errors.isNotEmpty) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await widget.api.send(
        '/kesiswaan-mobile/reports',
        body: {
          'id_siswa': _student,
          'id_kategori_pelanggaran': _category,
          'waktu_kejadian': _whenIso(),
          'tempat_kejadian': _place.text.trim(),
          'uraian': _description.text.trim(),
        },
      );
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: SchoolPageTitle(
        title: 'Catat pelanggaran',
        accent: PortalTone.of(context).color,
      ),
    ),
    body: ListView(
      padding: const EdgeInsets.all(16),
      children: [
        const SchoolContextHeader(
          title: 'Laporan pelanggaran',
          subtitle:
              'Catat kejadian dan pilih siswa serta kategori yang sesuai.',
          icon: Icons.report_outlined,
        ),
        const SizedBox(height: 16),
        const SchoolSectionTitle(
          'Rincian kejadian',
          icon: Icons.edit_note_outlined,
        ),
        SchoolCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('Pilih waktu kejadian dalam WIB.'),
              TextButton.icon(
                onPressed: _busy ? null : _pickWhen,
                icon: const Icon(Icons.calendar_today_outlined),
                label: Text(
                  'Waktu kejadian: ${_whenIso().replaceFirst('T', ' ').replaceFirst(':00+07:00', ' WIB')}',
                ),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _query,
                decoration: InputDecoration(
                  labelText: 'Cari nama atau NISN siswa',
                  suffixIcon: IconButton(
                    onPressed: _busy ? null : _lookup,
                    icon: const Icon(Icons.search),
                  ),
                ),
              ),
              const SizedBox(height: 12),
              DropdownButtonFormField<int>(
                value: _student,
                decoration: InputDecoration(
                  labelText: 'Siswa *',
                  errorText: _errors['student'],
                ),
                items: [
                  for (final row in _students)
                    DropdownMenuItem<int>(
                      value: row['id'] as int,
                      child: Text(
                        '${row['nama']} · ${row['nisn']}',
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                ],
                onChanged: _busy
                    ? null
                    : (value) => setState(() {
                        _student = value;
                        _errors.remove('student');
                      }),
              ),
              const SizedBox(height: 12),
              DropdownButtonFormField<int>(
                value: _category,
                decoration: InputDecoration(
                  labelText: 'Kategori *',
                  errorText: _errors['category'],
                ),
                items: [
                  for (final row in _categories)
                    DropdownMenuItem<int>(
                      value: row['id'] as int,
                      child: Text(
                        '${row['nama']}',
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                ],
                onChanged: _busy
                    ? null
                    : (value) => setState(() {
                        _category = value;
                        _errors.remove('category');
                      }),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _place,
                maxLength: 191,
                decoration: const InputDecoration(labelText: 'Tempat kejadian'),
              ),
              TextField(
                controller: _description,
                maxLength: 20000,
                maxLines: 5,
                onChanged: (_) => setState(() => _errors.remove('description')),
                decoration: InputDecoration(
                  labelText: 'Uraian kejadian *',
                  errorText: _errors['description'],
                ),
              ),
              if (_error != null)
                Text(
                  _error!,
                  style: TextStyle(color: Theme.of(context).colorScheme.error),
                ),
            ],
          ),
        ),
      ],
    ),
    bottomNavigationBar: SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
        child: FilledButton(
          onPressed: _busy ? null : _save,
          child: Text(_busy ? 'Menyimpan…' : 'Simpan laporan'),
        ),
      ),
    ),
  );
}
