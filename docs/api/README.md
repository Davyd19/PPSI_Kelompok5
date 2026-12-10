# Kontrak API

Base URL: `/api/v1`. Keberhasilan memakai `data`; kegagalan memakai `error.code` dan `error.message`. Route terlindungi memerlukan `Authorization: Bearer <access_token>`. Pemeriksaan hak dilakukan di backend.

| Area | Route utama | Pengguna |
|---|---|---|
| Autentikasi | POST /auth/login, POST /auth/refresh, POST /auth/logout, GET /auth/me | Akun sesuai platform |
| Admin | /admin/... | Admin web |
| Kesiswaan | /kesiswaan/... | Kesiswaan web |
| Kepala Sekolah | /kepala-sekolah/... | Kepala Sekolah web |
| Guru | /guru/... | Guru/Guru BK mobile |
| Pendampingan | /guru-bk/... dan /wali-kelas/... | BK/Wali sesuai kewenangan |
| Pembina | /pembina/... | Penugasan Pembina aktif |
| Siswa/Orang Tua | /student/..., /parent/... | Akun dan hubungan yang sah |
| Kesehatan | GET /health | Status aplikasi; bukan pemeriksaan MySQL |

Nama route rinci mengikuti berkas `backend/src/routes`. Jangan menganggap semua operasi tersedia hanya dari namespace ini. Endpoint demo hanya untuk pengembangan dan bukan sumber data operasional.

`POST /admin/hubungan/:id/akhiri` memerlukan Admin web dan body `{ "tanggal_selesai": "YYYY-MM-DD", "alasan": "..." }`. Tanggal merupakan hari terakhir hubungan berlaku (tidak boleh mendahului tanggal mulai atau melewati hari ini); alasan 1–191 karakter. Riwayat dipertahankan dan permintaan kedua setelah hubungan berakhir menghasilkan 409. Pembuatan hubungan melalui workflow Admin mengisi tanggal mulai hari ini dan tanggal selesai kosong. Saat aktivasi tahun ajaran, periode ekskul, anggota dan pembina aktif diteruskan tanpa membuka pendaftaran; aktivasi ulang tidak menggandakan catatan.

[API Admin](ADMIN.md) · [Workspace Kesiswaan](KESISWAAN_WORKSPACE.md) · [API BK/Wali](../development/BK_WALI.md) · [QR sekolah](SCHOOL_ATTENDANCE.md) · [Aturan sistem](../SYSTEM_RULES.md)

### Perpanjangan sesi web

`POST /api/v1/auth/keep-alive` memakai Bearer token sesi web yang masih berlaku. Respons `data.access_token` dan `data.expires_in` (1800 detik). Endpoint menolak sesi mobile (403) dan sesi kedaluwarsa/dicabut (401); tidak menerbitkan refresh token untuk web. Panggil hanya jika ada interaksi pengguna. Aktivitas web memperbarui sesi maksimal sekali per menit; setelah 30 menit diam web keluar. Token mobile tetap 900 detik.

- [Delegasi tugas ekskul kepada anggota](EKSKUL_DELEGATION.md): migrasi, penugasan, rekomendasi dan presensi siswa terdelegasi.

### Laporan Sekolah Kepala Sekolah

Semua route memakai sesi web Kepala Sekolah serta query opsional `mulai` dan `sampai` (YYYY-MM-DD, maksimal 367 hari; bawaan 30 hari terakhir). Isi laporan hanya angka agregat tanpa nama siswa, NISN, atau isi konseling.

- `GET /kepala-sekolah/laporan`: `data.judul`, `data.sekolah`, `data.periode` (`mulai`, `sampai`, `teks`), `data.dibuat`, dan `data.bagian` berupa daftar tabel `{ judul, kolom[], baris[][] }` untuk laporan lengkap (ringkasan utama, kehadiran per status, tren harian, laporan pelanggaran per status, pelanggaran per kategori, kasus per status, usia kasus aktif, ekstrakurikuler per kegiatan, prestasi per tingkat); terima juga query `bagian` seperti di bawah.
- `GET /kepala-sekolah/laporan.pdf`, `GET /kepala-sekolah/laporan.xlsx`, `GET /kepala-sekolah/laporan.csv`: unduhan dengan isi tabel yang sama. Query `bagian` memilih isi sesuai halaman: `ringkasan` (Ringkasan Eksekutif), `kasus` (Kasus & Penanganan), `ekskul` (Ekstrakurikuler), atau `lengkap` (bawaan, halaman Laporan Sekolah); nilai lain ditolak 422. Nama berkas `<ringkasan-eksekutif|kasus-penanganan|ekstrakurikuler|laporan-sekolah>-<mulai>_<sampai>.<ext>`. CSV memberi awalan kutip tunggal pada nilai yang diawali `= + - @`.

### Status pendaftaran ekskul oleh Pembina

`PATCH /pembina/kegiatan/:id` (sesi mobile Pembina dengan penugasan aktif) menerima `status_pendaftaran` (`DIBUKA`/`DITUTUP`), `kapasitas` (1–1000, tidak boleh di bawah jumlah anggota aktif) dan `deskripsi`. Respons `data`: `id`, `status_pendaftaran`, `kapasitas`. `GET /pembina/kegiatan` menyertakan `pendaftaran_mulai` dan `pendaftaran_selesai`; rentang tanggal ini diatur Admin. Siswa hanya dapat mengajukan pendaftaran jika status DIBUKA dan tanggal berada dalam rentang (bila diisi). Kapasitas diperiksa saat guru menerima pendaftar; keputusan terima/tolak tetap oleh guru.

- [Notifikasi dan pendampingan terintegrasi](NOTIFICATIONS.md)

- [Aturan dan API presensi Zuhur](PRESENSI_ZUHUR.md)

- [Profil sendiri, ganti sandi, foto, impor siswa dan aktivitas presensi](PROFILE_AND_IMPORT.md)
# Kontrak tambahan keamanan

- [Pengajuan prestasi siswa dan keputusan Kesiswaan](ACHIEVEMENT_SUBMISSIONS.md).
- [Profil dan impor siswa, termasuk pembatas parser](PROFILE_AND_IMPORT.md).
- Pada ekskul/periode nonaktif, guru dengan penugasan berlaku boleh membaca riwayat, mengoreksi catatan lama dengan alasan dan audit, serta menutup sesi terbuka. Pembukaan dan pencatatan awal ditolak; siswa delegasi tidak memiliki akses konteks nonaktif. Respons presensi dan daftar pertemuan Pembina memuat `konteks_aktif` untuk membantu UI; pemeriksaan server tetap menentukan izin.
