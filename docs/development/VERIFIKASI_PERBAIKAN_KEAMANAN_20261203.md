# Verifikasi implementasi perbaikan keamanan — 3 Desember 2026

Implementasi empat perbaikan yang disetujui pengguna. Ini merupakan catatan pengembangan dan regresi lokal, bukan sertifikasi keamanan atau hasil penetration testing. Perubahan lokal yang sudah ada dipertahankan; tidak membuat branch, commit, push, atau mengubah layanan produksi.

## Perubahan

1. **Pengajuan prestasi siswa.** Endpoint lama yang langsung mencatat prestasi resmi mengembalikan `410 CLIENT_UPDATE_REQUIRED`. Pengganti memakai DRAF → MENUNGGU → DITERIMA/DITOLAK, khusus individu non-ekskul. Bukti wajib satu JPEG/PNG maksimal 5 MB, diperiksa isi/piksel, diubah menjadi JPEG tanpa metadata, dan disimpan privat. Hanya siswa pemilik atau Kesiswaan untuk pengajuan terkirim dapat mengunduh. Persetujuan membuat portofolio, peserta, lampiran, keputusan, audit dan notifikasi dalam satu transaksi; guru pencatat adalah pemeriksa sebenarnya. Permintaan ulang tidak menggandakan hasil. Badge direkonsiliasi setelah commit. Mobile menyediakan draf/pengiriman/status dan web Kesiswaan menyediakan tinjauan/keputusan. Kontrak: `docs/api/ACHIEVEMENT_SUBMISSIONS.md`.
2. **Sesi mobile.** Generasi sesi diperiksa sebelum dan sesudah operasi asinkron serta sebelum replay autentikasi. Respons akun sebelumnya, refresh terlambat dan penggantian token password tidak boleh mengganti sesi akun baru. Refresh dalam generasi yang sama tetap dapat mengulang satu permintaan setelah 401. Penyimpanan sesi tetap berurutan dan antrean logout offline dipertahankan.
3. **Konteks ekskul nonaktif.** Pembukaan dan pengisian awal ditolak saat ekskul/periode nonaktif. Guru yang masih berwenang boleh membaca riwayat, menutup sesi yang sudah terbuka, atau mengoreksi baris yang sudah ada dengan alasan/audit. Campuran koreksi dan pengisian awal terlarang dibatalkan atomik. Siswa delegasi tetap memerlukan konteks aktif. Penguncian transaksi menyelaraskan pencatatan dan penonaktifan. Mobile menerima `konteks_aktif` untuk membatasi kontrol.
4. **Parser impor XLSX.** Maksimal input 5 MiB, 256 entri ZIP, hasil dekompresi nyata 25 MiB total/10 MiB per entri; CRC, ukuran, header lokal/direktori, jalur dan rentang diperiksa sebelum ExcelJS. ZIP64, arsip terenkripsi/tidak konsisten dan format tidak didukung ditolak. Parser berjalan dalam proses terpisah dengan heap V8 128 MiB, deadline 15 detik dan satu slot per proses API, tanpa antrean. Pembatalan menghentikan worker dan slot dilepas sesudah proses benar-benar keluar. Hanya satu sheet, maksimal 1.000 baris; formula/tautan/objek sel ditolak. Kegagalan tidak membuat batch impor. Tidak menambah dependency.

## Pemeriksaan yang dijalankan

| Pemeriksaan | Hasil |
|---|---|
| Backend `npm test` | 52 lulus |
| Backend `npm run test:security:unit` | 7 lulus |
| Backend `node --test --test-concurrency=1 tests/security-fixes.integration.js tests/student-import-choices.integration.js` | 15 lulus: 8 keamanan + 7 pilihan impor |
| Backend `tests/profile-import.integration.js` pada fixture QA baru | 15 lulus |
| Web `npm test` | 31 lulus |
| Web `npm run lint` dan `npm run build` | Lulus |
| Mobile `flutter test --no-pub` | 261 lulus sebelum penambahan dua kasus token terlambat |
| Mobile `flutter test --no-pub test/auth_generation_test.dart` setelah penambahan | 5 lulus, termasuk dua kasus tambahan refresh/password |
| Mobile `flutter analyze --no-pub` | Tidak ada issue |

Regresi mencakup kepemilikan/role, bukti wajib, draf belum resmi, idempotensi dan persetujuan bersamaan, penolakan beralasan, rollback ketika notifikasi gagal, penonaktifan ekskul/periode bersamaan, pembatas dekompresi aktual, timeout/cancel/slot worker, respons sesi lama, serta validasi UI dan pemeliharaan input sesudah gagal simpan.

Database yang dibuat khusus untuk pemeriksaan ini: `sim_admin_security_20261203_j2x162_qa`, `sim_admin_security_20261203_final_qa`, dan `sim_admin_security_20261203_release_qa`. Semuanya memakai fixture dummy dan konfigurasi test eksplisit; konfigurasi lokal `.env` tidak dimuat dalam NODE_ENV=test. Tidak ada database lama yang di-reset atau di-drop. Migrasi baru berhasil diterapkan pada QA kosong. Berkas bukti dummy milik suite keamanan dibersihkan oleh suite; database QA dipertahankan.

Percobaan mengulang beberapa suite pada database QA yang sama sempat gagal pada login fixture karena suite profil sengaja mengganti sandi akun dummy, termasuk Admin. Suite profil akhirnya lulus 15 kasus di QA baru; suite keamanan/pilihan impor diisolasi dari suite tersebut dan lulus 15 kasus. Eksekusi awal yang dibatasi sandbox Windows tidak dapat memakai loopback/cache SDK; pengulangan yang diizinkan memakai localhost QA dan SDK lokal. Tidak memasang dependency.

## Penerapan dan batas verifikasi

- Terapkan migrasi tambahan `20261203000200-achievement-submissions.js` melalui mekanisme migrasi biasa pada lingkungan tujuan, setelah backup dan pemeriksaan konfigurasi lingkungan. Migrasi ini baru dijalankan pada QA dalam pekerjaan ini. Jangan menggunakan sync alter/reset atau menimpa akun.
- Rilis backend, web dan mobile yang mendukung kontrak baru bersama-sama; mobile lama akan menerima instruksi pembaruan dari endpoint prestasi lama. Sertakan direktori bukti privat dalam backup dan batasi izin filesystem. Tidak ada APK yang dibangun.
- Portofolio lama tidak dibatalkan otomatis: source lama tidak memberi provenance yang cukup untuk menentukan kebenaran tiap catatan. Kesiswaan perlu meninjau data lama secara berwenang dan memakai pembatalan/rekomputasi badge yang tersedia bila diperlukan.
- Batas heap V8 bukan jaminan batas total RSS proses atau sandbox OS. Satu slot berlaku per proses API; deployment multi-instance harus memperhitungkan kapasitas gabungan. Worker tidak diberi konfigurasi/koneksi database.
- Widget test tidak membuktikan perilaku image picker, secure storage, atau aplikasi pada perangkat Android nyata. Tidak dilakukan uji perangkat, pengujian visual browser manual desktop/mobile, penetration testing, atau uji beban produksi.
- Bukti yang didukung hanya JPEG/PNG; PDF dan prestasi tim/ekskul tidak termasuk alur pengajuan ini. Penyimpanan sementara foto dan pengiriman ulang diperiksa melalui unit/widget/API fixture, bukan perangkat nyata.
- Perbaikan ini tidak memvalidasi seluruh keamanan repository maupun konfigurasi infrastruktur produksi.
