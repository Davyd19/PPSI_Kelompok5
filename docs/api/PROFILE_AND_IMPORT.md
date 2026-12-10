# Profil akun, impor data master, dan aktivitas presensi

Seluruh route menggunakan base `/api/v1`, Bearer token, format `{data}` atau `{error:{code,message,details?}}`. Hak akses diperiksa server pada setiap permintaan.

## Profil akun sendiri

| Metode dan route | Perilaku |
|---|---|
| GET `/auth/profile` | Identitas, kontak, peran/tugas, kelas aktif siswa, dan `avatar_version` akun sendiri. |
| PATCH `/auth/profile` | Hanya `email` dan `telepon`; kosong menjadi NULL. Atribut resmi ditolak, bukan diabaikan. |
| POST `/auth/avatar` | Body biner JPEG/PNG, maksimal 2 MB. |
| GET `/auth/avatar` | Foto akun sendiri sebagai JPEG; 404 bila belum ada. |
| POST `/auth/avatar/remove` | Menghapus referensi foto dan kembali ke inisial. |
| POST `/auth/password` | `kata_sandi_lama`, `kata_sandi_baru`, `konfirmasi_kata_sandi`. |

Email maksimal 191 karakter dengan format email; telepon 8–15 digit dengan awalan + opsional. Nama resmi, login, NIS/NISN, jenis kelamin, agama, kelas, status, dan peran dikelola Admin. Agama dan jenis kelamin wajib untuk siswa baru; nilai kosong pada data lama tetap perlu diperbaiki Admin secara eksplisit.

Foto diperiksa berdasarkan isi, bukan ekstensi. Server membatasi gambar 16 juta piksel, memproses orientasi, menghapus metadata, mengubah ke JPEG maksimal 512×512, serta memakai nama berkas acak. Foto berada di `backend/storage/avatars`, bukan direktori publik. Penggantian mencatat audit dan membersihkan foto lama setelah transaksi berhasil. Sertakan direktori avatar dalam backup.

Kata sandi baru 10–128 karakter dan berbeda dari sandi lama. Sandi lama dan konfirmasi harus cocok. Dalam satu transaksi server mengubah hash, mencabut seluruh sesi lama, dan menerbitkan sesi baru untuk perangkat yang melakukan perubahan. Klien harus mengganti access token dan, untuk mobile, refresh token yang tersimpan. Respons tetap `data.access_token`, `data.expires_in` (1800 web / 900 mobile), dan `data.refresh_token` untuk mobile. Kata sandi/hash/token tidak masuk audit. Endpoint Guru lama tetap tersedia sebagai adaptor kompatibilitas.

## Impor siswa Admin

Tersedia melalui Data Master → Siswa → Impor Excel. Impor siswa bukan pemindahan kelas, pergantian username, reset sandi akun lama, atau penghapusan massal. Data Master → Guru dan Orang Tua memiliki impor tersendiri seperti dijelaskan di bawah.

| Metode dan route | Perilaku |
|---|---|
| GET `/admin/student-import/template` | Workbook satu sheet dengan kolom teks. |
| POST `/admin/student-import/preview?mode=ADD&year=<id>` | Body biner .xlsx; `mode` ADD atau UPDATE. |
| PATCH `/admin/student-import/:id/rows/:line` | Ubah nilai satu baris pratinjau dan validasi ulang batch sebelum commit. |
| POST `/admin/student-import/:id/commit` | JSON `{konfirmasi:true, decisions:[{line:2,action:"APPLY"}]}`; pemilik pratinjau harus sama. |

Kolom: `nisn`, `nama`, `nis`, `jenis_kelamin`, `agama`, `identitas_login`, `kata_sandi_awal`, `email`, `telepon`, `kelas`, `tanggal_masuk`. Gunakan NISN sebagai teks sepuluh digit, jenis kelamin L/P, agama dari pilihan Admin, dan tanggal YYYY-MM-DD. Kolom opsional boleh kosong. File maksimal 5 MB, satu sheet, 1.000 baris data; formula, tautan dan tipe sel khusus ditolak. Ukuran arsip setelah dibuka dibatasi 25 MB.

- **ADD:** NISN baru memerlukan nama, jenis kelamin, agama, username unik lintas akun, dan sandi awal 10–128 karakter. Jika kelas diisi, pilih tahun ajaran dan isi tanggal masuk yang berada dalam tahun tersebut. Akun dan keanggotaan kelas disimpan bersama.
- NISN yang sudah ada dengan data sama ditandai **SKIP**. Data berbeda yang lolos validasi pada mode ADD ditandai **CONFLICT**. Pengguna harus memilih **Lewati baris** atau **Gunakan perubahan dari file** setelah membaca perubahan sebelum/sesudah. Tidak membuat identitas kedua berdasarkan nama yang sama.
- **UPDATE:** NISN harus sudah terdaftar. Hanya nama, NIS, jenis kelamin, agama, email dan telepon yang dapat diperbarui. Sel opsional kosong mempertahankan nilai lama; gunakan halaman detail untuk menghapus nilai. Username dan sandi lama dipertahankan, termasuk bila kolom sandi awal terisi.
- Kelas berbeda harus menggunakan alur perpindahan kelas. Impor tidak menutup riwayat kelas atau hubungan keluarga secara diam-diam.
- NISN/NIS/username berulang dalam file, NIS bentrok, username digunakan akun lain, pilihan tidak sah, tanggal salah, atau kelas tidak ditemukan membuat pratinjau tidak valid.

Respons pratinjau memuat `batch_id`, `valid`, `counts` NEW/UPDATE/SKIP/CONFLICT/ERROR, serta baris `{line,nisn,name,status,errors,changes,allowed_actions}`. Tidak mengirim sandi/hash ke browser. Pratinjau berlaku 30 menit; payload server hanya menyimpan hash sandi untuk akun baru. Tidak ada siswa yang disimpan pada tahap ini.

Commit memvalidasi ulang dalam transaksi dengan penguncian yang sama seperti pengelolaan akun Admin. Jika data berubah sejak pratinjau, respons 409 `IMPORT_STALE` dan seluruh batch batal. Pratinjau kedaluwarsa menghasilkan 409 `IMPORT_EXPIRED`. Semua baris yang akan diterapkan harus valid dan konflik harus diputuskan; kegagalan satu baris yang diterapkan membatalkan semuanya. Commit ulang batch yang sudah berhasil mengembalikan hasil sebelumnya tanpa menambah akun atau audit kedua. Unggah ulang file untuk pratinjau baru jika terjadi konflik perubahan data setelah pemeriksaan atau data tidak valid.

## Impor Guru dan Orang Tua Admin

Admin memilih tab Guru atau Orang Tua, mengunduh template yang sesuai, mengunggah satu file `.xlsx`, lalu melihat status serta perubahan setiap baris. Pratinjau dapat diedit sebelum commit; penyimpanan hanya dilakukan setelah seluruh kesalahan diperbaiki dan setiap konflik diberi pilihan **Lewati** atau **Timpa**. Tidak ada tindakan hapus massal. Berkas maksimal 5 MB dan 1.000 baris, menggunakan parser terisolasi dan batas ZIP yang sama dengan impor siswa.

| Metode dan route | Perilaku |
|---|---|
| GET `/admin/account-import/:kind/template` | Template Guru atau Orang Tua; `kind` adalah `guru` atau `orang_tua`. |
| POST `/admin/account-import/:kind/preview?mode=ADD` | Body biner `.xlsx`; mode `ADD` atau `UPDATE`. Menghasilkan `batch_id` dan `rows`. |
| PATCH `/admin/account-import/:kind/:id/rows/:line` | JSON perubahan kolom template untuk satu baris; seluruh batch divalidasi ulang. |
| POST `/admin/account-import/:kind/:id/commit` | JSON `{konfirmasi:true,decisions:{"2":"SKIP"|"OVERWRITE"}}`; pilihan wajib untuk setiap baris CONFLICT. |

Guru memakai `identitas_pegawai`, `nama`, `identitas_login`, `kata_sandi_awal`, `email`, `telepon`. Orang Tua memakai `identitas_login`, `nama`, `kata_sandi_awal`, `email`, `telepon`, `nisn_anak`, `jenis_hubungan` (AYAH/IBU/WALI), `tanggal_mulai` (YYYY-MM-DD). Satu baris Orang Tua menghubungkan satu anak. Username yang sama boleh muncul pada beberapa baris Orang Tua hanya bila identitas dan kontak konsisten serta NISN anak berbeda. Akun lama tidak dapat diubah kata sandinya melalui impor; kata sandi baru minimal 10 karakter, hanya hash yang disimpan di batch server. NISN anak harus sudah terdaftar.

Batch berlaku 30 menit dan hanya pemilik pratinjau yang dapat mengedit atau menyimpan. Commit atomik memeriksa perubahan akun sejak pratinjau. Baris ERROR menggagalkan commit; CONFLICT memerlukan keputusan eksplisit; NEW dan UPDATE diterapkan, SKIP diabaikan. Mengulang commit batch yang berhasil mengembalikan hasil yang sama. Akun Guru/Orang Tua yang sudah ada dikenali melalui username, bukan nama. Hubungan Orang Tua dengan anak tidak ditimpa diam-diam bila hubungan aktif berbeda.

## Peran tambahan dan identitas unik

Admin dapat memberi akun Guru yang sudah ada peran tambahan ADMIN, KESISWAAN, KEPALA_SEKOLAH, atau GURU_BK melalui `GET/PUT /admin/guru/:id/grants`; body PUT `{roles:[...]}` mengganti seluruh daftar peran tambahan. Perubahan mencabut sesi lama sehingga pengguna harus masuk ulang. Guru BK tetap memakai akun Guru, dengan penanda jelas di Data Master. NISN dan NIS siswa serta ID pegawai Guru memiliki indeks unik pada skema. Migrasi `20261210000200-global-login-identity.js` menambah registri username unik lintas Guru, Siswa, dan Orang Tua; migrasi berhenti sebelum perubahan skema jika menemukan bentrokan data lama.

## Aktivitas presensi Guru

| Metode dan route | Perilaku |
|---|---|
| GET `/guru/presensi/zuhur/peserta` | Jumlah siswa aktif, Muslim yang memenuhi konteks kelas, dan data agama/jenis kelamin belum lengkap. |
| POST `/guru/presensi/sesi/:id/peserta/perbarui` | Menambahkan peserta Muslim yang memenuhi konteks sesi Zuhur baru sebelum jendela QR berakhir. |
| GET `/guru/presensi/sesi/:id/aktivitas?page=1&kelas=<id>&status=<kode>` | Riwayat audit presensi, 20 kejadian/halaman, terbaru dahulu. |

Pembaruan peserta tidak menghapus peserta lama atau mengubah presensi yang sudah tercatat. Sesi Zuhur baru tanpa peserta ditolak dengan pesan melengkapi data Admin. Siswa yang tidak masuk sesi mendapat alasan yang lebih jelas, termasuk agama belum lengkap/non-Muslim atau perlu pembaruan peserta oleh guru.

Aktivitas menampilkan nama, kelas, waktu, sumber dan status saat kejadian. Koreksi tetap menjadi kejadian tersendiri. Mobile menyegarkan setiap 10 detik hanya saat halaman aktif dan aplikasi di depan; kegagalan mempertahankan daftar terakhir. Ini terpisah dari formulir input manual.

## Migrasi dan pengujian

Jalankan `npm ci` dan `npm run db:migrate` dari backend. Migrasi `20261203000100-profile-and-student-import.js` menambah foto akun, email siswa dan tabel sementara batch impor tanpa menghapus identitas lama. Tidak ada `sync alter`.

`npm run test:profile-import` hanya boleh diarahkan ke database `sim_admin_*_qa` dengan migrasi dan seed development. Pengujian mengubah sandi serta membuat data, sehingga jangan menggunakan database utama. Lihat laporan pengujian di direktori development.

### Pilihan per baris impor

- NEW dan UPDATE diterapkan secara bawaan, tetapi dapat dipilih SKIP (Lewati baris). CONFLICT belum mempunyai tindakan bawaan; harus memilih APPLY atau SKIP. SKIP yang berarti tidak berubah tidak memerlukan pilihan.
- APPLY pada CONFLICT menggunakan hanya perubahan atribut yang sudah divalidasi dan tersimpan pada batch server. Tidak mengganti NISN, username, kata sandi, status akun atau kelas. Tidak menerima data pembaruan bebas dari browser.
- ERROR tidak dapat dilewati atau dipaksa timpa: perbaiki file/mode, lalu periksa ulang. Ini termasuk duplikat identitas, akun lain yang memakai username, nilai tidak sah, atau kelas/tanggal tidak valid.
- Baris SKIP tidak menyentuh siswa, akun, hubungan, kelas atau audit perubahan. Perubahan data oleh pihak lain pada baris yang dilewati tidak membatalkan baris lain yang dipilih. Fingerprint tetap diperiksa untuk semua baris APPLY.
- decisions opsional untuk kompatibilitas klien lama pada batch tanpa konflik. Setiap entri hanya berisi line numerik dan action APPLY/SKIP. Nomor baris tidak dikenal, pilihan berulang, properti tambahan, tindakan hapus, atau pemaksaan SKIP/APPLY pada ERROR ditolak server.
- Hasil commit tetap created/updated/skipped. Commit pertama yang berhasil menentukan hasil batch; pengiriman ulang tidak menjalankan keputusan lain. Ringkasan konfirmasi UI dihitung dari pilihan seluruh halaman, bukan hanya halaman tabel yang sedang terlihat.
# Pembatas pemrosesan impor

Input XLSX maksimum 5 MB. Preflight membatasi **byte dekompresi aktual**: total 25 MB, 10 MB per-entry, maksimum 256 entry. Metadata direktori/local header, CRC dan panjang aktual harus konsisten; path tidak aman, duplikat, ZIP64, enkripsi dan metode kompresi selain stored/deflate ditolak. Tidak ada ekstraksi ke disk. Satu sheet, 1.000 siswa, kolom template serta penolakan formula/tautan tetap berlaku.

Preflight dan ExcelJS dijalankan dalam child process terpisah tanpa konfigurasi DB/kredensial, satu pekerjaan per proses API, tanpa antrean tak terbatas, deadline 15 detik dan V8 old-space 128 MiB. Batas V8 tidak menyatakan seluruh RSS dibatasi. Worker dihentikan saat gagal/timeout/klien terputus, dan slot baru tersedia setelah proses keluar. Parser sibuk menghasilkan `429 IMPORT_BUSY`; input/limit/timeout menghasilkan `422 IMPORT_INVALID`; worker tidak dapat dimulai menghasilkan `503 IMPORT_UNAVAILABLE`. Error tidak mengirim stack, XML atau data siswa. Batch belum dibuat bila parsing gagal.

