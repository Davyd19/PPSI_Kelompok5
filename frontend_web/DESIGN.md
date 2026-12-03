# Panduan UI Web

Acuan: portal Kesiswaan pada main terbaru. Berlaku untuk seluruh tabel dan interaksi terkait pada Admin, Kesiswaan, dan Kepala Sekolah; susunan dashboard serta grafik tetap dipertahankan. [Identitas bersama](../docs/design/DESIGN.md).

## Kerangka

Gunakan PortalShell: sidebar terang dengan identitas navy, header sekolah/profil, lalu judul/deskripsi halaman, aksi utama, indikator, filter, dan panel data. Admin memakai kerangka yang sama. Panel utama tidak mempunyai lebar tetap yang memotong layar.

- Judul halaman 24–30 px; judul panel 16–18 px; isi 14 px; teks bantuan minimum 12 px.
- Kartu radius 16 px; kontrol 12 px; jarak antarpanel 16–24 px. Hindari kartu berlapis untuk setiap label.
- Desktop memakai sidebar; <=860 px memakai drawer. Pada <=600 px filter/form turun satu kolom. Hanya tabel/grafik yang boleh bergulir horizontal.
- Footer dan panel profil tidak memuat klaim keamanan/koneksi yang tidak didukung.

## Data dan tindakan

ManagementUi menyediakan status, kelompok aksi baris, modal, notifikasi, skeleton, dan empty state. Gunakan useConfirm untuk konfirmasi; jangan gunakan window.confirm/alert/prompt. Tombol aksi utama halaman tetap berlabel. Aksi umum per baris memakai ikon (detail, ubah, akhiri/ganti/hapus sesuai kewenangan). Tindakan proses Tinjau, Verifikasi, dan Catat Keputusan tetap berlabel. Gunakan RowAction dengan jenis action eksplisit, title dan aria-label; jangan menentukan jenis aksi dari teks tombol. Tidak memakai tombol Lainnya.

Tabel memiliki kepala biru muda, pemisah halus, kolom aksi konsisten, pencarian/filter, dan pagination. Status berbeda dibedakan label serta warna semantik. Penolakan/error merah; menunggu amber; aktif/berhasil hijau; informasi biru; Belum Diisi abu-abu.

Form panjang menggunakan halaman penuh; form pendek modal dengan judul, isi, dan footer Batal/Simpan. Tampilkan pesan server dan kesalahan kolom tanpa membuang isian. Tutup form yang berubah meminta konfirmasi. Tombol penyimpanan dinonaktifkan selama permintaan berjalan.

Bukti laporan diunduh melalui API Kesiswaan berizin, bukan URL berkas publik. CSV menggunakan filter yang sama dengan tabel. Tidak menampilkan berhasil sebelum respons penyimpanan diterima.


Pengambilan data GET mencoba ulang maksimal dua kali (jeda 700 ms dan 1.500 ms) untuk gangguan jaringan, timeout, atau HTTP 502/503/504. Loading tetap berlangsung sampai berhasil atau percobaan habis; pembatalan navigasi menghentikan permintaan dan jeda retry. Kesalahan autentikasi/validasi dan operasi tulis tidak diulang otomatis.

## Pemeriksaan

Tinjau lebar 1280 dan 390 px: sidebar/drawer, kartu, filter, tabel, menu aksi, modal, formulir panjang, fokus keyboard, keadaan gagal/kosong. Jalankan npm run lint dan npm run build setelah perubahan komponen. Jangan mengembalikan seluruh CSS lama dari stash karena dapat mengubah portal lain.

## Admin: halaman berpusat pada data utama

Dashboard menampilkan KPI, persebaran siswa, akun/penugasan, kelengkapan data dan aktivitas. Klik indikator membuka pengelolaan terkait. Semua statistik berasal dari API.

Data Master menjadi pusat siswa/guru/orang tua. Detail memuat identitas, akun dan relasi; nama relasi dapat diklik untuk membuka data terkait. Klik dua kali baris merupakan pintasan tambahan, bukan pengganti tombol detail atau pemicu perubahan.

Kelas & Akademik menampilkan kelas terlebih dahulu dengan pilihan tahun ajaran/semester. Anggota dan wali dikelola dari detail kelas dengan pilihan riwayat lengkap. Peran utama tetap tunggal; tugas Wali/Pembina dikelola melalui penugasan.

Badge menggunakan katalog kartu, pemilih 24 ikon, formulir bertahap, level dengan satu syarat, serta pratinjau. Versi berjalan/sudah digunakan ditampilkan terkunci; versi baru untuk semester mendatang dibuat dalam alur yang sama.

Login dipakai bersama oleh Admin, Kesiswaan, Kepala Sekolah. Formulir kanan dipertahankan. Foto kiri diperlebar dengan rasio asli 4:3, tanpa rotasi dan tanpa memotong papan nama; panel foto disembunyikan pada layar kecil.


## Kesiswaan: konteks siswa dan detail terpadu

Menu Pusat Siswa membuka direktori nama/NISN dan kelas. Profil memiliki tab Ringkasan, Kehadiran, Pelanggaran, Penanganan yang Diizinkan, dan Prestasi. Nama siswa di antrean, laporan, rekap dan prestasi menuju profil yang sama. Detail memakai URL, tombol kembali mempertahankan konteks daftar; double-click merupakan pintasan tambahan.

Kategori menampilkan identitas dan kartu versi bersama laporan terkait. Prestasi menampilkan peserta, bukti dan audit; tombol koreksi/pembatalan hanya pada non-ekskul aktif. Formulir siswa terisi awal ketika dibuat dari profil, tetap mendukung tim. Rekap memakai tab kehadiran/pelanggaran, dengan pratinjau dan unduhan CSV memakai filter sama.

Dashboard memisahkan antrean verifikasi laporan dari antrean keputusan usulan. Semua KPI interaktif membuka bagian terkait. Kartu detail memakai radius 20 px, kartu kecil 16 px, kontrol 12 px, warna/navy dan komponen ManagementUi bersama. Layar sempit memakai susunan bertingkat; hanya tabel/grafik yang menggulir horizontal. Login dan portal Admin dipertahankan.


## Tabel: tampilan yang dipertahankan

Susunan tabel portal sebelum revisi komponen DataTable terpadu dipertahankan. Tidak menambahkan avatar inisial, panel filter bertumpuk, kepala kolom pengurutan, atau tinggi baris baru. Pencarian tetap berupa input berikon dengan satu bingkai dan filter tetap berupa pilihan yang terbaca, mengikuti referensi. Tombol muat ulang/reset serta aksi baris menggunakan ikon dengan tooltip dan nama aksesibel. Bentuk tabel, kolom, pagination, detail dan proses bisnis sebelumnya tetap berlaku.

## Tabel bersama: data dan proses

- TableFrame menyediakan satu batas tabel, gulir lokal dan region berlabel. TableIdentity menampilkan nama utama dan identitas pendukung tanpa avatar. TableToolbar mengelompokkan pencarian/filter; StatusTabs memakai tombol aria-pressed, bukan tab panel palsu.
- Acuan data master adalah referensi akun UPT Bahasa; acuan proses adalah daftar penugasan. Warna tetap navy, panel putih radius 16 px, kepala biru keabu-abuan, isi 14 px dan pendukung 12 px, padding sel 14/16 px. Angka rata kanan; aksi di kanan. Nama siswa dan NISN ditampilkan satu kolom.
- Satu toolbar, satu bingkai pencarian, tanpa kartu filter bertumpuk, pengurutan baru atau seleksi massal. Pencarian dan pagination tetap mengikuti mekanisme halaman. Jangan menambahkan KPI dari jumlah baris halaman aktif.
- RowActions hanya mengatur tata letak. RowAction menerima detail/edit/delete/end/replace/resetPassword/upload/download/version sebagai ikon; review/verify/decision berlabel. Handler, izin dan disabled dipertahankan. Target ikon 36 px desktop dan 44 px perangkat sentuh.
- Tab status laporan dan usulan memakai filter API yang sudah ada, mempertahankan periode/pencarian dan mengembalikan pagination ke halaman pertama. Prestasi memakai satu area pencarian. Bedakan hasil filter kosong dari data belum tersedia.
- Kepala Sekolah tetap baca-saja, dengan data, grafik dan CSV yang sama. Dialog pendek memakai header, konten dan footer bersama; formulir panjang tetap halaman. Jangan menambahkan progres persentase pada status kasus.
- Uji lebar 1280/390 px, nama panjang, scrolling tabel, filter, status, pagination, izin aksi, formulir batal/konfirmasi, CSV dan klik ulang sidebar. Sidebar, login, backend, sesi, database serta mobile berada di luar perubahan ini.

### Pemeriksaan penerapan — 29 November 2026

Lint, build Vite, 11 tes web dan git diff --check lulus. Browser menggunakan API/database QA terpisah. Tabel Data Master, guru/penugasan, kelas, ekskul, Pusat Siswa, kategori, prestasi, rekap dan usulan diperiksa selesai dimuat; contoh Admin/Kesiswaan/Kepala Sekolah ditinjau pada 1280 dan 390 px dengan gulir horizontal lokal. Pencarian kosong/reset, tab status, pembukaan laporan, pembatalan edit tanpa kehilangan isian, konfirmasi hapus (dibatalkan), unduh CSV, baca-saja pimpinan, klik ulang sidebar serta error koneksi dan Coba Lagi diperiksa. Pagination pada data QA hanya satu halaman sehingga tombol batas diperiksa nonaktif; perpindahan antarhalaman tidak diuji ulang. Tidak menjalankan ulang seluruh transaksi CRUD/UAT atau mobile karena perubahan hanya pada penyajian web.

## Detail ekstrakurikuler terpadu

Menu Ekstrakurikuler membuka Daftar Ekstrakurikuler. Detail menampilkan identitas, pilihan tahun ajaran dan empat tab: Informasi, Pembina, Agenda Pertemuan, Anggota. Periode bukan lagi halaman bertingkat; periode yang belum tersedia menampilkan Siapkan Tahun Ajaran. Tautan detail periode lama diarahkan ke detail ekskul dan tahun ajaran yang sama.

Informasi mengelola identitas dan pengaturan periode. Pembina menggunakan tabel/aksi penugasan bersama. Agenda menampilkan tanggal/jam WIB, agenda/lokasi, status pertemuan, status presensi dan aksi ikon. Anggota hanya baca, memuat siswa/NISN serta masa keanggotaan. Formulir agenda menyimpan setelah tombol Simpan Pertemuan; pembatalan meminta alasan melalui dialog. Tahun ajaran/tab dipertahankan melalui URL. Saat formulir terbuka, konteks tidak dapat diganti; navigasi keluar meminta konfirmasi isian.

Tetap gunakan kartu, tabel dan dialog bersama. Layar sempit menumpuk pilihan tahun ajaran dan menggulir tabel secara lokal; tidak ada tombol presensi Admin.

Agenda ekskul Admin menampilkan kolom Penanggung jawab secara baca-saja. Jika tidak ada tugas anggota yang berlaku, tampilkan Guru Pembina. Tidak menambahkan kontrol delegasi siswa pada web.

## Pengelolaan keluarga dua arah

Detail Orang Tua menyediakan Hubungkan Anak: pilih siswa yang sudah ada atau buat siswa/akun dan kelas awal opsional. Detail Siswa tetap menyediakan pilihan/membuat Orang Tua. Detail Kelas juga menyediakan Buat siswa baru dengan kelas awal terisi. Keberhasilan kembali memuat workspace asal; kegagalan mempertahankan isian dan tidak meninggalkan akun setengah jadi.

## Aksi tabel Admin dan ikon badge

Tabel Admin memakai satu tombol bertuliskan Detail. Tombol membuka halaman pengelolaan yang sama dengan tautan identitas; rincian relasi tampil dalam workspace induk dengan aksi Ubah, Ganti, Akhiri dan Hapus di dalam detail, bukan di baris tabel. Detail tidak langsung membuka modal editor. Formulir ubah pendek serta konfirmasi tetap dapat memakai dialog. Tahun/semester dikelola dalam panel halaman; agenda ekskul memiliki detail sebelum Ubah/Batalkan. Pertahankan filter, pagination dan konteks tahun ketika kembali.

Pemilih ikon badge hanya menampilkan gambar dan status terpilih, tanpa nama kode ikon yang terlihat. Label pembaca layar tetap tersedia. Ikon hanya tampilan dan tidak menentukan sumber atau aturan badge.

Data Master siswa menampilkan jenis kelamin dan agama dari metadata bersama. Nilai lama yang belum lengkap diberi penanda; label L/P pada formulir ditampilkan Laki-laki/Perempuan. Status Tidak Salat tersedia pada rekap Kesiswaan dengan warna semantik bahaya, terpisah dari Alfa dan Berhalangan.

## Profil dan impor siswa

Profil Saya memakai dialog bersama dari menu akun untuk kontak, foto dan ganti sandi; identitas resmi hanya dibaca. Impor Siswa berada di Data Master tab Siswa: template, mode, konteks tahun ajaran, pratinjau per baris, konfirmasi, dan hasil. Simpan dinonaktifkan saat ada baris bermasalah. Gunakan dialog dan tombol yang sama dengan pengelolaan lain; kesalahan tidak membuang isian.

Data Master memisahkan tab Admin, Kesiswaan dan Kepala Sekolah dari Guru/Orang Tua/Siswa. Pemisahan adalah konteks tampilan berdasarkan satu peran utama, dengan detail dan formulir akun bersama. Tabel pengelola tidak memuat kolom kelas/ekskul binaan; tombol tambah menyebut jenis akun sesuai tab. Tidak menambahkan halaman akun duplikat di luar Data Master.

Pratinjau impor siswa memakai dialog lebar dengan gulir horizontal hanya di tabel. Tiap konflik menampilkan nilai sebelum/sesudah dan pilihan Lewati baris/Gunakan perubahan dari file. Pilihan tetap tersimpan saat berpindah halaman; ringkasan dan konfirmasi mencakup seluruh file. Simpan dinonaktifkan selama ada konflik belum dipilih atau baris tidak valid. Tidak ada tombol Hapus siswa pada alur impor.
## Pengajuan prestasi individu

Halaman Prestasi memakai dua tab: Prestasi Resmi dan Pengajuan Siswa, tanpa menu sidebar baru. Antrean pengajuan memiliki pencarian judul/nama/NISN, filter status, pagination, detail dan unduhan bukti privat. Gunakan komponen tabel/modal/konfirmasi bersama. Keputusan Terima menjelaskan pembentukan prestasi resmi; Tolak wajib catatan. Kesalahan mempertahankan catatan; setelah sukses tampilkan pesan tersimpan, termasuk pembaruan badge tertunda bila relevan. Kesiswaan tidak membaca draf siswa.
