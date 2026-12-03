# Verifikasi profil, impor siswa, dan presensi — 3 Desember 2026

Implementasi lokal di C:\Davyd\ProjectPPSI. Tidak membuat branch, commit, push atau APK. Pengujian yang mengubah akun dilakukan pada database QA; database db_ppsi diganti dengan demo baru setelah backup dan setelah backend dihentikan oleh pengguna.

## Hasil implementasi

- API dan UI profil bersama untuk seluruh akun web/mobile: kontak, foto, serta ganti sandi dengan sandi lama dan konfirmasi. Identitas resmi/kelas/peran/agama/jenis kelamin tetap Admin. Foto diolah dan dilindungi API.
- Ganti sandi menyimpan hash, audit tanpa rahasia, pencabutan sesi lama, serta sesi pengganti dalam satu transaksi. Permintaan klien lama tidak boleh mengeluarkan sesi baru yang sudah diterima.
- Impor Excel Siswa melalui template → mode/tahun ajaran → pratinjau → konfirmasi. NISN sebagai pencocokan, 1.000 baris/5 MB, sel formula ditolak, kolom kosong mempertahankan data lama, username/sandi lama tidak diganti. Konflik atau perubahan setelah pratinjau membatalkan seluruh batch. Commit berulang/bekerja bersamaan tidak menggandakan akun.
- Monitor Aktivitas Presensi di halaman QR Guru: nama, kelas, waktu, sumber, status, filter dan pagination. Polling 10 detik berhenti ketika halaman tidak aktif/aplikasi di belakang.
- Kesiapan peserta Zuhur sebelum pembukaan, penolakan sesi tanpa peserta, penjelasan kegagalan scan yang lebih spesifik, dan pembaruan snapshot yang hanya menambahkan peserta tanpa menghapus catatan lama.
- Siswa baru wajib mempunyai agama serta jenis kelamin. Nilai NULL pada database lama tidak ditebak oleh migrasi.

## Pemeriksaan otomatis

| Pemeriksaan | Hasil |
|---|---|
| Backend unit `npm run test:unit` | 51/51 lulus |
| Integrasi profil, password, avatar, impor dan monitor | 15/15 lulus pada QA tersendiri |
| Regresi workspace Admin | 4/4 lulus pada QA tersendiri |
| Regresi API Admin | 16/16 lulus pada QA tersendiri |
| Regresi Zuhur | 8/8 lulus pada QA tersendiri |
| Dataset demo dan login aktor | 6/6 lulus pada QA demo |
| Web `npm test` | 26/26 lulus |
| Web lint dan production build | Lulus |
| Dart format lib/test | 101 file diperiksa, tidak ada format tersisa |
| Flutter analyze | Tidak ada issue |
| Flutter test seluruh suite | 256/256 lulus |
| Migrasi dari kosong | Lulus pada beberapa database QA baru |
| Pemulihan backup lalu upgrade | Lulus, 180 siswa dipertahankan dan 14 migrasi tercatat |
| Login seluruh aktor pada demo lokal baru | 9/9 lulus; workspace dan profil API 200 |

Skenario integrasi mencakup kontak salah dan atribut terlarang; berkas gambar palsu/lebih dari 2 MB; unggah/baca/hapus foto; sandi lama salah, konfirmasi berbeda, sandi terlalu pendek; pencabutan access/refresh token lama; sesi web pengganti 30 menit; template XLSX; pratinjau tanpa penyimpanan; impor ulang sama; perbarui tanpa mengubah sandi; konflik NIS/username/NISN; formula dan workbook palsu; batas 1.000/1.001 baris serta lebih dari 5 MB; kelas/tanggal tidak valid; pratinjau kedaluwarsa, berbeda pemilik dan stale; rollback baris sebelumnya; commit bersamaan; audit bebas atribut sandi/token; kesiapan dan pembaruan peserta Zuhur; serta log aktivitas.

Widget test baru menjalankan profil pada 360 dan 390 dp dengan teks diperbesar dan keyboard terbuka. Gagal menyimpan mempertahankan isian, konfirmasi sandi salah tidak mengirim permintaan, kegagalan memuat foto mempertahankan data profil, dan kegagalan profil tetap menyediakan retry/logout. Monitor diuji agar tidak melakukan polling di belakang dan tetap menampilkan daftar terakhir saat pembaruan gagal.

Pengujian Flutter adalah widget/transport test, bukan pengujian kamera atau galeri Android nyata. APK tidak dibangun. Pemeriksaan browser manual menyeluruh untuk formulir baru belum dilakukan; hasil web di atas berasal dari unit/SSR/kontrak API, lint dan build. Tidak mengklaim uji runtime iOS atau seluruh fitur di luar perubahan ini.

## Database lokal dan pemulihan

Reset `db_ppsi` selesai tanpa DROP. Migrasi metadata dipertahankan dan bertambah menjadi 14. Hasil akhir: 180 siswa, 24 pegawai, 160 orang tua, enam kelas, dan 1.894 pencapaian badge. Ada 12 siswa non-Muslim; tidak dimasukkan ke snapshot Zuhur. Data agama/jenis kelamin kosong: 0. Peserta sesi Zuhur yang sudah difinalisasi tetapi tidak memiliki catatan: 0.

Cadangan tepat sebelum reset:
`C:\Davyd\ProjectPPSI\backend\storage\backups\db_ppsi\2026-12-03T07-54-01-103Z`

Uji pemulihan menggunakan cadangan sebelumnya pada hari yang sama:
`C:\Davyd\ProjectPPSI\backend\storage\backups\db_ppsi\2026-12-03T07-49-39-455Z`

Dipulihkan ke `sim_admin_restore_profile_mx798089_qa`, kemudian dimigrasikan. Cadangan menyertakan SQL, lampiran dan direktori avatar jika tersedia; manifest memetakan direktori. Berkas backup dan daftar sandi tetap lokal, diabaikan Git.

Daftar akun baru: `backend/storage/demo/db_ppsi/akun-demo.csv`. Admin: `admin`; sandi demo: `Sekolah2026!`. Akun/tugas utama lainnya ada pada [panduan demo](DEMO_SCHOOL.md). Seluruh sesi lama sudah dikosongkan; masuk kembali setelah backend dinyalakan.

## Menjalankan kembali

Database lokal ini sudah dimigrasikan dan diisi, jadi cukup jalankan `npm run dev` dari backend. Jalankan web seperti biasa. APK lama perlu dibangun/dipasang ulang oleh pengembang untuk memakai UI mobile baru.

Anggota tim yang menarik perubahan menjalankan `npm ci` dan `npm run db:migrate` dari backend. Jangan menjalankan reset demo pada database yang datanya ingin dipertahankan. Rincian kontrak ada pada [Profil dan impor](../api/PROFILE_AND_IMPORT.md).
