# Verifikasi pilihan konflik impor siswa — 3 Desember 2026

Pratinjau impor menampilkan CONFLICT untuk perbedaan data siswa yang lolos validasi pada mode Tambah. Pengguna memilih Lewati baris atau Gunakan perubahan dari file. Baris baru/pembaruan juga dapat dilewati. NISN, username, sandi lama, kelas dan status tidak ditimpa melalui pilihan ini. ERROR tetap harus diperbaiki pada file atau mode, tanpa pilihan paksa timpa.

Pemeriksaan yang dijalankan:

- 7/7 integrasi pilihan baris lulus pada database QA: konflik tanpa pilihan ditolak; APPLY mempertahankan username/sandi; SKIP tidak membuat/menghapus/mengubah siswa; validasi tidak dapat dilewati; pilihan palsu/berulang ditolak; data stale membatalkan transaksi; commit bersamaan menghasilkan satu hasil.
- 15/15 regresi profil/impor/presensi lulus pada database QA terpisah.
- 53/53 unit backend dan 31/31 tes web lulus. Web lint/build lulus.
- Ringkasan dan pilihan lintas halaman diuji pada helper UI. Belum dilakukan uji interaksi browser manual untuk kontrol pratinjau baru.

Tidak ada migrasi baru, reset atau perubahan data database utama. Mobile tidak berubah dan tidak dibangun ulang. Source tetap lokal, tanpa commit/push. Kontrak terbaru: [Profil dan impor](../api/PROFILE_AND_IMPORT.md).
