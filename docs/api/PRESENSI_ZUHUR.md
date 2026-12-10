# Presensi Zuhur dan riwayat bersama

## Pemasangan

Dari folder backend jalankan `npm run db:migrate`, lalu restart backend. Tidak perlu DROP/reset atau seed ulang. Migrasi 20261202000200 menambah agama, jenis kelamin, penanda aturan sesi baru, waktu finalisasi, dan peserta_sesi_zuhur. Sesi lama tetap legacy dan tidak dibuatkan ketidakhadiran otomatis.

Data siswa lama tetap NULL untuk agama/jenis kelamin; lengkapi lewat Data Master Admin. Seeder pengembangan/demo baru mengisi data fiktif tersebut. Seed development tidak menimpa akun lama; seed demo tetap hanya untuk database kosong. Jangan mengisi agama seluruh siswa sebagai Islam hanya agar pengujian lewat.

## Endpoint

- `GET /api/v1/student/attendance/zuhur`: `session_id`, `eligible`, `eligible_student`, `window` (`BELUM_ADA_SESI`, `TERJADWAL`, `AKTIF`, `BERAKHIR`), `can_declare`, `status`, `profile_incomplete` untuk akun sendiri.
- `POST /api/v1/student/attendance/zuhur/:id/berhalangan`: body `{ "konfirmasi": true }`. Hanya siswi Muslim peserta sesi Zuhur hari ini sejak sesi dibuat sampai jendela berakhir atau sesi ditutup, tanpa presensi sebelumnya. Respons 201 data presensi; 403 jika tidak berhak, 409 bila sesi tidak menerima atau sudah tercatat, 422 bila konfirmasi/ID tidak valid.
- `POST /api/v1/student/attendance/scan`: tetap memakai `qr_code`; tidak menerima PIN/kode manual. Keberhasilan menyertakan `jenis_sesi`, `status_kehadiran`, waktu dan identitas yang sudah ada.
- `GET /api/v1/student/attendance/history?year=&month=` dan `/parent/attendance?year=&month=&child_id=&jenis=`: rincian per sesi meliputi `id_sesi`, `jenis_sesi`, `jenis_label`, `status`, `status_label`, waktu, metode dan keterangan. `check_out_time` tetap NULL untuk kompatibilitas, tidak ditampilkan sebagai pulang.
- Statistik menambah `sakit`, `berhalangan`, `tidak_salat`, `belum_diisi`. Persentase tidak memasukkan Berhalangan/Belum Diisi ke penyebut. `TERLAMBAT` lama tetap terbaca.
- Parent tetap mendapat `children` dan `child`. Semua permintaan dengan `child_id` memeriksa hubungan aktif; tidak ada akses saudara otomatis melalui ID pemberitahuan lain.

## Finalisasi dan koreksi

Snapshot hanya siswa Muslim pada pembukaan sesi baru. Setelah waktu QR berakhir, finalisasi terjadwal 10 detik dan pemeriksaan sebelum API membaca/menulis mengisi TIDAK_SALAT hanya untuk catatan yang belum ada. Metode otomatis OTOMATIS_ZUHUR; pernyataan siswi PERNYATAAN_SISWI. Audit dan notifikasi berada dalam transaksi yang sama.

Perpanjangan jendela QR mempertahankan riwayat. Scan sah dapat mengganti TIDAK_SALAT otomatis yang belum dikoreksi guru; presensi manual dilindungi. Guru menggunakan Ubah Presensi untuk catatan yang sudah terbentuk otomatis, baik siswa maupun siswi. Status TIDAK_SALAT tidak boleh dipakai pada sesi pagi.

## Pengujian

Gunakan database QA `sim_admin_*_qa` untuk `npm run test:zuhur`; suite membuat skenario khusus dan tidak boleh dijalankan pada db_ppsi. Suite QR memakai `sim_qr_window_*_qa`. Uji widget: `flutter test --no-pub test/school_attendance_flow_test.dart`. Scanner pada widget memakai kamera palsu, bukan pengujian kamera HP. Build APK dilakukan pengguna, dengan alamat API tunnel yang benar.
