# Verifikasi presensi sekolah dan rekap keluarga — 2 Desember 2026

## Hasil perubahan

Pemindai siswa tidak menyediakan kode/PIN manual atau hasil simulasi. Keberhasilan API menampilkan dialog kemudian membuka tab Riwayat. Siswa dan orang tua memakai SchoolAttendanceHistory bersama: kalender, rincian Masuk/Zuhur terpisah, status, waktu, dan sumber pencatatan. Header ekskul tab tidak ganda. Rekap orang tua mempunyai pilihan anak, bulan, dan jenis sesi.

Sesi Zuhur baru memakai snapshot siswa Muslim. Siswi Muslim dapat menyatakan Berhalangan dengan konfirmasi, saat QR aktif dan belum ada presensi. Status tersimpan PENGECUALIAN_SAH; siswa laki-laki/tidak berhak ditolak server. QR berakhir mengisi TIDAK_SALAT hanya pada catatan yang belum ada. Finalisasi dikunci per sesi dan aman dijalankan berulang. Koreksi guru tidak ditimpa; scan setelah perpanjangan hanya boleh mengganti ketidakhadiran otomatis yang belum dikoreksi.

Agama/jenis kelamin ditambah ke model, migrasi, formulir Admin, dan seeder baru. Data historis tidak ditebak dan sesi lama tidak diisi otomatis. GET mobile memiliki maksimal dua retry dengan jeda 1/2 detik; operasi tulis tidak diulang otomatis.

## Pemeriksaan yang dijalankan

| Pemeriksaan | Hasil |
|---|---|
| Flutter seluruh suite `flutter test --no-pub` | 252/252 lulus |
| Flutter analyzer | Tidak ada masalah |
| Format Dart | 97 file, 0 perlu perubahan |
| Backend unit | 50/50 lulus |
| Integrasi Zuhur | 8/8 lulus |
| Integrasi notification workspace | 12/12 lulus |
| Integrasi QR window | 2/2 lulus |
| Web unit | 24/24 lulus |
| Web lint/build | Lulus |
| Migrasi QA kosong | Lulus |
| Migrasi QA berisi data | Lulus; jumlah siswa/presensi/notifikasi sebelum-sesudah tetap 3/3/14 |
| Lockfile Flutter | Hash tetap B41A3D04FF0BAC1FAAFE06C11058B38EF8E6A0086DBB1CB32ECE7DB1F825C309 |

Integrasi memakai database QA terpisah, antara lain sim_admin_zuhur_final_mx63rf2a_qa (8 skenario), sim_admin_zuhur_mx63ckrh_qa (12 skenario), dan sim_qr_window_zuhur_mx63jjzh_qa (2 skenario). Migrasi populated memakai sim_admin_notifikasi_20261202_mx5zzk5r_qa. db_ppsi tidak dimigrasikan atau direset pada pengerjaan ini.

Log lokal tersedia di D:\Kuliah\Semester 7\PPSI\output\pengujian\internal, termasuk zuhur-flutter-final.log, zuhur-existing-migrate.log, dan log bernama database QA terkait.

## Cakupan dan batas

Integrasi mencakup snapshot dan perubahan profil, pengajuan sah/tidak sah/ulang, konfirmasi, kedaluwarsa, perpanjangan QR, koreksi kedua jenis kelamin, tidak menimpa koreksi, dua sesi sehari, dua anak, penolakan anak di luar hubungan, rekap guru/orang tua, serta batas tepat waktu dan dua finalizer bersamaan. Regresi notifikasi dan QR lama dipertahankan; tes lama setelah kedaluwarsa Zuhur kini memakai koreksi karena status otomatis sudah ada.

Widget mencakup kalender bersama, pemilih anak dan filter, konfirmasi Berhalangan, retry GET tiga percobaan tanpa pengulangan POST, header ekskul tunggal, serta deteksi QR palsu → dialog sukses → tab Riwayat nyata. Kamera widget disimulasikan menggunakan platform scanner palsu. Ini bukan pengujian kamera/APK pada HP. APK tidak dibangun.

Fixture endpoint yang tidak diimplementasikan menggunakan 404; skenario GET 503 sementara dan POST 503 tetap diuji secara khusus. Kesalahan pemuatan awal pada HP belum direproduksi secara langsung; retry telah diuji terhadap kegagalan sementara yang disimulasikan. Tidak dilakukan commit/push.

## Mengaktifkan di lokal

1. Hentikan backend sementara.
2. Dari C:\Davyd\ProjectPPSI\backend jalankan `npm run db:migrate`, lalu `npm run dev`.
3. Lengkapi agama dan jenis kelamin siswa melalui Data Master sebelum membuka sesi Zuhur baru. Data lama tetap kosong sampai dilengkapi; tidak perlu DROP/reset atau seed ulang.
4. Build/instal ulang APK dengan API_BASE_URL tunnel yang benar. Backend, MySQL, dan tunnel tetap menyala selama digunakan.

Lihat docs/api/PRESENSI_ZUHUR.md untuk kontrak endpoint dan aturan transisi.
