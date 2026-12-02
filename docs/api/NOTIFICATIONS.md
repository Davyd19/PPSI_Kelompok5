# Notifikasi dalam aplikasi dan integrasi pendampingan

## Menjalankan perubahan

Dependency laporan main terbaru mencakup exceljs dan pdfkit. Dari backend jalankan npm ci bila belum terpasang, lalu npm run db:migrate dan restart backend. Tidak perlu DROP/reset atau seed ulang. Migrasi 20261202000100 menambah konteks notifikasi serta pilihan berbagi jadwal tanpa mengubah akun, isi notifikasi lama atau status baca lama.

## Endpoint mobile

- GET /api/v1/student/notifications dan /parent/notifications: unread_count, filter_tabs, groups. Orang tua juga mendapat children untuk filter.
- GET /api/v1/{student|parent}/notifications/:id: detail sekaligus menandai dibaca. ID adalah ID penerima, bukan ID notifikasi bersama.
- POST /api/v1/{student|parent}/notifications/read-all atau /read: body id opsional; tanpa id menandai seluruh hasil dalam konteks yang diizinkan.
- Orang tua mendukung query child_id pada daftar, detail dan penandaan baca. Tanpa filter menampilkan semua anak yang berhak diakses dan informasi umum. Hubungan berakhir menghilangkan akses pada informasi anak tersebut.
- Item menyertakan child_id, child_name dan target opsional {kind,id,child_id}. Tujuan adalah PRESENSI/PENANGANAN untuk orang tua, EKSKUL/TUGAS_EKSKUL/BADGE untuk siswa. API tujuan memeriksa akses kembali. Tidak ada URL bebas dari klien.

## Pembentukan dan privasi

Presensi tercatat atau berubah, laporan menjadi TERVERIFIKASI, jadwal yang secara eksplisit dibagikan, dan riwayat dengan orang_tua_dilibatkan serta ringkasan diizinkan menghasilkan notifikasi orang tua. Presensi belum diisi tidak menghasilkan Alfa atau pemberitahuan ketidakhadiran.

Siswa mendapat keputusan pendaftaran, penugasan/pencabutan tugas ekskul, serta pemberian/pengaktifan/pencabutan badge. Data bersumber dari proses bisnis, bukan seed saja. Audit memanggil helper pembentukan notifikasi dalam transaksi yang sama, dengan kunci audit unik. Pengulangan pemrosesan kejadian tidak menggandakan penerima. Tidak ada backfill massal untuk audit lama.

Catatan internal dan alasan penanganan BK tidak disalin ke notifikasi. Jadwal hanya mengirim tanggal/waktu dan petunjuk koordinasi. Profil orang tua/siswa tidak menerima tujuan atau rencana internal. Notifikasi lama tanpa siswa terkait ditampilkan umum; tidak dibackfill dengan tebakan.

## Pendampingan bersama

- Router /guru-bk dan /wali-kelas tetap memakai pendampingan.routes/controller yang sama, bukan controller paralel.
- GET /guru-bk/siswa?q=...: pencarian siswa aktif (maksimal 50), hanya BK mobile.
- POST /guru-bk/kasus: id_siswa, sumber_pengajuan (KONSELING/RUJUKAN_WALI_KELAS/LAINNYA), alasan_pembukaan (maksimal 191). Menghasilkan penanganan tanpa laporan, respons 201 {data:{id,sumber:'PENANGANAN'}}.
- GET /guru-bk/kasus/:id/laporan-tersedia?sumber=PENANGANAN dan POST /guru-bk/kasus/:id/laporan?sumber=PENANGANAN dengan id_laporan: hanya laporan siswa yang sama, terverifikasi, belum terhubung dan belum selesai.
- POST rencana-konseling mempertahankan kontrak lama dan menambah boolean dibagikan_ke_orang_tua. Nilai bawaan untuk rencana baru false; pengeditan tanpa field mempertahankan pilihan lama.

## Pengujian

Gunakan DB_NAME dengan pola sim_admin_*_qa. Jalankan npm run test:notifications-workspace, npm run test:bk, npm run test:admin-workspace serta tes ekskul terkait. Jangan menjalankan tes kasus duplikat lama yang memakai data lokal tanpa guard QA. Build APK dilakukan pemilik proyek; push notification belum diimplementasikan.

## Navigasi detail mobile

Detail siswa dan orang tua menggunakan NotificationDetailBody bersama: kategori, judul, waktu, identitas anak bila relevan, isi, lalu aksi terkait. Filter anak saat ini diteruskan ke detail dan dipertahankan setelah kembali. Pencarian dan kategori daftar tidak dihapus saat kembali.

Koleksi badge dari notifikasi dibuka dalam Scaffold dengan AppBar dan tombol kembali; tab Badge tetap memakai komponen koleksi yang sama dalam kerangka workspace. Tujuan tanpa konteks anak pada orang tua, jenis tidak dikenal, atau ID ekskul tidak valid tidak menampilkan tombol. Notifikasi tanpa tujuan tetap dapat dibaca. Tujuan yang sudah dihapus/tidak lagi diizinkan menampilkan error API dan pengguna dapat kembali. Tidak ada perubahan endpoint atau migrasi pada perbaikan ini.

Status baca ditentukan oleh API, bukan langsung diubah ketika baris diketuk. Daftar dimuat ulang setelah detail ditutup, lonceng dimuat ulang saat kembali ke workspace. Kegagalan penandaan baca tidak menampilkan pesan sukses.
