# Data demo sekolah

Data ini fiktif untuk presentasi lokal, bukan identitas atau kejadian sekolah sebenarnya. Seeder development lama tetap tersedia untuk pengujian; seeder demo memakai nama orang dan tidak membuat akun `contoh.*`.

## Mengisi database kosong

Dari folder backend, jalankan `npm run db:migrate`, lalu `npm run db:seed:demo`. Database yang sudah berisi data bisnis akan ditolak. Referensi peran Guru bawaan migrasi boleh sudah tersedia.

## Mengganti data lokal

Hentikan backend terlebih dahulu, aktifkan MySQL, lalu dari backend jalankan:

```powershell
npm.cmd run db:demo:reset -- --database=db_ppsi
```

Di PowerShell Windows gunakan npm.cmd agar argumen target diteruskan. Target harus sama dengan DB_NAME. Perintah hanya bekerja pada development/test dan MySQL lokal. Anda tidak perlu DROP database. Cadangan SQL, lampiran dan foto profil disiapkan terlebih dahulu di `backend/storage/backups/<database>/<waktu>/`. Setelah backup lengkap, migrasi tambahan dijalankan, tabel aplikasi dikosongkan, lalu data demo diisi. Struktur dan SequelizeMeta dipertahankan. Perintah tidak menghapus berkas unggahan lama.

Jika perintah gagal, jangan berulang kali reset tanpa memeriksa penyebab. Baca lokasi backup yang ditampilkan. SQL adalah cadangan sebelum reset; lampiran dan pemetaan direktori ada di manifest.json. Untuk pemulihan, hentikan backend, pilih database tujuan yang benar di phpMyAdmin, lalu impor database.sql; alternatif gunakan klien mysql dengan perintah `source <path-database.sql>`. Pulihkan direktori lampiran dari manifest bila berkasnya sudah berubah. Berkas SQL memuat hash akun lama: simpan lokal dan jangan commit.

## Dataset dan akun

Dataset: 180 siswa, enam kelas (X-1 sampai XII-2), 24 pegawai, 160 akun orang tua, enam ekstrakurikuler, riwayat semester berjalan, pelanggaran/pendampingan, prestasi, pengajuan prestasi siswa dalam berbagai status, badge otomatis, notifikasi dan audit. Kalender presensi demo menggunakan Senin–Jumat; bukan kalender resmi sekolah. Sesi sekolah hari pengisian sengaja belum dibuat untuk demo QR langsung. Nama siswa dan orang tua menggunakan pasangan nama yang sesuai jenis kelamin; semua siswa mempunyai agama dan jenis kelamin. Sesi Zuhur demo memakai snapshot siswa Muslim, dengan Hadir, Berhalangan dan Tidak Salat yang terpisah; siswa non-Muslim tidak dimasukkan. Saat ini dataset membutuhkan sedikitnya 70 hari semester berjalan agar semua riwayat dapat diperagakan.

Sandi semua akun demo baru: **Sekolah2026!**. Akun dan tugas lengkap tersedia di `backend/storage/demo/<database>/akun-demo.csv`; statistik serta pemetaan tanpa sandi di ringkasan-demo.json. Kata sandi tersebut hanya untuk demo lokal.

Untuk presentasi di server AWS, gunakan [panduan deploy](../../deploy/README.md). Seeder presentasi menghasilkan data dan akun dengan alur aplikasi yang sama, tetapi meminta sandi terpisah yang tidak disimpan di CSV atau repo. Jangan menjalankan seeder lokal ini pada server publik.

| Login | Tampilan/tugas | Platform |
|---|---|---|
| admin | Admin | Web |
| ratna.puspita | Kesiswaan | Web |
| arif.rahman | Kepala Sekolah | Web |
| andi.prasetyo | Guru | Mobile |
| siti.rahmawati | Guru BK | Mobile |
| hendra.saputra | Guru dan Wali Kelas XI-1 | Mobile |
| yusuf.hidayat | Guru dan Pembina Seni Musik | Mobile |
| budi.santoso | Guru, Wali Kelas X-1, Pembina Pramuka | Mobile |
| naufal.pratama | Siswa X-1 | Mobile |
| rizal.pratama | Orang tua Naufal dan Alya | Mobile |
| alya.ramadhani | Siswa X-1, pengurus pendaftaran dan PJ pertemuan Pramuka | Mobile |

Satu akun membuka satu workspace; tugas tambahan menjadi menu dalam akun yang sama. Badge dihitung dari data sumber. Lihat Koleksi Badge melalui tab Badge atau kartu di beranda siswa. Setelah seed selesai, jalankan `npm run dev` dan login kembali; sesi lama sudah dikosongkan.
