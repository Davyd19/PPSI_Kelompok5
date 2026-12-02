# Verifikasi integrasi 2 Desember 2026

## Hasil perubahan

- Perbaikan main sampai 24a0d0f diintegrasikan pada file lokal; perubahan retry API web tetap dipertahankan. Branch, commit, push dan merge Git tidak dijalankan. Controller/router kasus paralel yang belum terpasang tidak dijadikan implementasi kedua.
- BK/Wali tetap memakai controller pendampingan bersama dengan pembatasan penanggung jawab/kelas, privasi, audit, serta penjagaan status dan keputusan bersamaan. BK dapat membuka penanganan tanpa laporan dan menghubungkan laporan siswa yang sama.
- Jadwal konseling hanya dibagikan bila BK memilihnya. Isi internal, tujuan dan alasan pembukaan tidak ditampilkan pada profil siswa/orang tua atau notifikasi.
- Ekskul mobile menampilkan identitas klub, lalu tahun ajaran dan bagian pengelolaannya. Perbaikan teman mengenai buka/tutup pendaftaran dan tanggal/jam dipertahankan. Masa keanggotaan yang berakhir tidak lagi dianggap aktif pada halaman siswa.
- Siswa menggunakan Beranda/Riwayat/Ekskul/Profil. Badge dari Beranda, notifikasi dari lonceng. Guru/BK/Wali/Pembina mempertahankan empat tab Guru bersama.
- Notifikasi nyata dibentuk dalam transaksi audit untuk kejadian yang disepakati. Konteks anak dan penerima diperiksa kembali saat dibaca. Tidak menggunakan Firebase atau push notification pada tahap ini.
- Admin dapat memilih/membuat anak dari Orang Tua, memilih/membuat Orang Tua dari Siswa, serta membuat siswa dengan kelas awal dari detail Kelas.
- Dependency laporan Kepala Sekolah dipasang melalui npm ci; pemuatan src/app kini berhasil tanpa kesalahan exceljs.

## Pemeriksaan yang dijalankan

| Pemeriksaan | Hasil |
|---|---|
| Unit backend npm test | 49 lulus |
| Regresi backend npm run test:integration | 43 lulus |
| Admin workspace, delegasi, ekskul/kepsek dan BK/Wali terfokus | 24 lulus; sebagian tercakup ulang pada regresi utama |
| Notifikasi dan workflow keluarga tambahan | 7 lulus |
| Upgrade migrasi dengan data lama | 1 lulus; isi dan waktu baca tetap sama, migrasi ulang aman |
| Web npm test | 22 lulus |
| Web lint dan build | Lulus |
| Flutter test | 225 lulus |
| Flutter analyze | Tidak ada masalah |
| dart format --output=none --set-exit-if-changed lib test | 91 file, tidak ada perubahan diperlukan |
| git diff --check | Tidak ada kesalahan whitespace |

Skenario tambahan mencakup rollback akun/relasi, relasi ganda, konteks dua anak, akses penerima lain, pengakhiran hubungan, penandaan baca per anak, pembentukan notifikasi idempoten, privasi BK, notifikasi verifikasi, pengajuan ekskul bersamaan dan keluar lalu mendaftar lagi. Tes widget memeriksa navbar, lonceng, filter anak, pilihan periode ekskul, serta formulir pembukaan penanganan.

## Database dan batas pemeriksaan

Pengujian menggunakan sim_admin_integration_20261202_qa, sim_admin_final_20261202_qa dan sim_admin_upgrade_9a38aa32_qa. Database utama tidak di-drop/reset; migrasi baru belum dijalankan pada database utama. Database QA dipertahankan untuk penelusuran.

Migrasi baru: 20261202000100-notification-context. Sebelum mencoba aplikasi pada database lokal, jalankan npm run db:migrate dari backend lalu restart server. Tidak perlu seed ulang. Riwayat keanggotaan memakai tanggal harian: penerimaan masa kedua dengan tanggal mulai yang sama ditolak dengan pesan konflik, bukan server error; pengajuan dapat tetap menunggu sampai hari berikutnya.

Tidak ada build APK, pengujian emulator/perangkat Android, atau runtime iOS. Pemeriksaan layar kecil/teks diperbesar menggunakan widget test; ini bukan pengganti pengujian perangkat. Notifikasi lama tetap umum jika tidak memiliki konteks anak; tidak dilakukan pengiriman historis massal.

Audit dependency masih melaporkan masalah pada alat pengembangan (cross-spawn transitif dan rantai sequelize-cli). cross-spawn tidak termasuk dependency produksi menurut npm ls --omit=dev. Tidak dilakukan npm audit fix --force atau upgrade besar di luar pekerjaan ini.
