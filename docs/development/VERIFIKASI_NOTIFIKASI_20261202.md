# Verifikasi notifikasi mobile — 2 Desember 2026

Perbaikan lokal pada C:\Davyd\ProjectPPSI. Tidak ada commit/push, migrasi baru, reset, atau penulisan pengujian ke db_ppsi.

## Perbaikan

- Tujuan notifikasi badge sekarang memiliki Scaffold dan AppBar. Komponen koleksi yang sama tetap digunakan oleh tab Badge.
- Retry koleksi badge tidak lagi mengembalikan Future dari callback setState.
- Detail siswa/orang tua menggunakan NotificationDetailBody bersama, sesuai kontrak API; kategori, judul, waktu, anak, isi, lalu tombol informasi terkait. Metadata lama yang tidak ada dalam kontrak tidak ditampilkan.
- Pilihan anak saat ini diteruskan ke detail; pencarian, filter dan konteks anak dipertahankan ketika kembali.
- Siswa tidak langsung ditandai sudah membaca ketika baris diketuk. Status berasal dari API; daftar dan lonceng diperbarui setelah kembali. Permintaan penandaan ganda dicegah.
- Tujuan tidak dikenal, ID ekskul tidak valid, dan konteks anak yang hilang tidak menampilkan aksi buntu. Halaman tujuan tetap memeriksa akses dan menyediakan penanganan error.
- Respons daftar usang dan callback setelah layar ditutup tidak mengubah state layar yang sudah tidak aktif.

## Hasil pengujian

| Pemeriksaan | Hasil |
|---|---|
| Backend notifications-workspace.integration.js | 12/12 lulus |
| Flutter notification_flow_test + navigation_notifications_test + widget_test | 28/28 lulus |
| Flutter mobile_ui_consistency_test | 162/162 lulus |
| flutter analyze --no-pub | Tidak ada masalah |
| dart format --output=none --set-exit-if-changed lib test | 94 file, tidak ada perubahan format |
| git diff --check | Lulus |

Backend memakai database baru sim_admin_notifikasi_20261202_mx5zzk5r_qa dengan migrasi serta seed pengembangan. Log: D:\Kuliah\Semester 7\PPSI\output\pengujian\internal\sim_admin_notifikasi_20261202_mx5zzk5r_qa-notifications.log.

## Cakupan

Backend memeriksa pembentukan notifikasi presensi/koreksi, verifikasi pelanggaran, jadwal konseling yang dibagikan, pendaftaran, tugas pengurus, pemberian/pencabutan/pengaktifan badge; transaksi rollback, deduplikasi, privasi BK, perbedaan status baca setiap penerima, filter anak, hubungan berakhir, akun lain, ID tidak valid/hilang, tanpa autentikasi, token salah dan penandaan berulang. Suite juga mencakup regresi hubungan keluarga dan kuota ekskul sebelumnya.

Widget memeriksa daftar → detail → koleksi badge → pencarian → kembali, konteks anak sampai tujuan presensi, filter setelah kembali, unread list/lonceng, daftar kosong, kegagalan jaringan dan retry, detail tidak tersedia dan retry, kegagalan tandai semua tanpa sukses palsu, tujuan yang tidak dikenal/invalid, akses tujuan yang ditolak untuk seluruh jenis tujuan yang didukung, serta retry badge pada layar kecil dengan teks diperbesar dan keyboard. Pemeriksaan konsistensi mencakup lebar 360/390 dp dan skala teks 1.0/1.3.

## Batas

Widget menggunakan mock HTTP; integrasi backend menggunakan MySQL QA nyata. Keduanya tidak merupakan pengujian APK di emulator/perangkat. Tidak membangun APK atau menguji notifikasi OS/push. Notifikasi yang diverifikasi adalah kotak masuk dalam aplikasi. Penugasan PJ pertemuan memakai cabang pembentukan TUGAS_EKSKUL yang sama, tetapi skenario produser baru pada suite ini secara khusus memakai pengurus pendaftaran.
