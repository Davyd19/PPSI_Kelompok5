import 'package:flutter/material.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import '../../network/auth_api.dart';

class ScanQrScreen extends StatefulWidget {
  const ScanQrScreen({super.key, this.api});
  final AuthApi? api;
  @override
  State<ScanQrScreen> createState() => _ScanQrScreenState();
}

class _ScanQrScreenState extends State<ScanQrScreen>
    with WidgetsBindingObserver {
  final _scanner = MobileScannerController(
    detectionSpeed: DetectionSpeed.noDuplicates,
  );
  bool _busy = false;
  bool _recorded = false;
  bool _flash = false;
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _scanner.dispose();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (!_scanner.value.hasCameraPermission) return;
    if (state == AppLifecycleState.resumed && !_busy && !_recorded) {
      _scanner.start();
    } else if (state == AppLifecycleState.paused) {
      _scanner.stop();
    }
  }

  Future<void> _scan(String code) async {
    if (_busy || _recorded || code.isEmpty) return;
    setState(() => _busy = true);
    await _scanner.stop();
    try {
      if (widget.api == null) throw const AuthError('API belum dikonfigurasi.');
      final data = await widget.api!.studentScanAttendance(qrCode: code);
      if (!mounted) return;
      setState(() {
        _busy = false;
        _recorded = true;
      });
      await showDialog<void>(
        context: context,
        barrierDismissible: false,
        builder: (dialog) => AlertDialog(
          icon: const Icon(
            Icons.check_circle_outline,
            color: Colors.green,
            size: 44,
          ),
          title: const Text('Presensi berhasil'),
          content: Text(
            "${data['jenis_sesi'] == 'ZUHUR' ? 'Salat Zuhur' : 'Presensi Masuk'} tercatat pada ${data['check_in_time'] ?? '—'}.",
          ),
          actions: [
            FilledButton(
              onPressed: () => Navigator.pop(dialog),
              child: const Text('Lihat riwayat'),
            ),
          ],
        ),
      );
      if (mounted) Navigator.pop(context, true);
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(error.toString())));
      setState(() => _busy = false);
      await _scanner.start();
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: Colors.black,
    appBar: AppBar(
      title: const Text('Pindai Presensi Sekolah'),
      backgroundColor: Colors.black,
      foregroundColor: Colors.white,
      actions: [
        IconButton(
          tooltip: 'Ganti kamera',
          icon: const Icon(Icons.cameraswitch_outlined),
          onPressed: _busy || _recorded ? null : () => _scanner.switchCamera(),
        ),
        IconButton(
          tooltip: 'Senter',
          icon: Icon(_flash ? Icons.flashlight_on : Icons.flashlight_off),
          onPressed: () async {
            await _scanner.toggleTorch();
            if (mounted) setState(() => _flash = !_flash);
          },
        ),
      ],
    ),
    body: Stack(
      children: [
        MobileScanner(
          controller: _scanner,
          onDetect: (capture) {
            for (final barcode in capture.barcodes) {
              final code = barcode.rawValue;
              if (code != null) {
                _scan(code);
                break;
              }
            }
          },
          errorBuilder: (context, error) => Center(
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: Text(
                'Kamera belum dapat digunakan. Periksa izin kamera, lalu buka ulang pemindai. Jika tetap gagal, hubungi guru untuk pencatatan manual.',
                style: const TextStyle(color: Colors.white),
                textAlign: TextAlign.center,
              ),
            ),
          ),
        ),
        const Center(
          child: Icon(Icons.crop_free, color: Colors.white70, size: 220),
        ),
        Align(
          alignment: Alignment.bottomCenter,
          child: SafeArea(
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (_busy)
                    const CircularProgressIndicator(color: Colors.white),
                  const SizedBox(height: 12),
                  Text(
                    _busy
                        ? 'Memproses presensi…'
                        : 'Arahkan kamera ke QR sekolah yang ditampilkan guru. Kode berubah setiap 20 detik.',
                    style: const TextStyle(color: Colors.white),
                    textAlign: TextAlign.center,
                  ),
                ],
              ),
            ),
          ),
        ),
      ],
    ),
  );
}
