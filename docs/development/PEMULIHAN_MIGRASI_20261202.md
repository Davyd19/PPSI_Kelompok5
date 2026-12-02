# Pemulihan metadata migrasi — 2 Desember 2026

## Penyebab dan perbaikan

MySQL Windows menyimpan tabel metadata dengan nama sequelizemeta. Pengecualian reset demo sebelumnya membandingkan nama secara peka huruf besar/kecil dengan SequelizeMeta, sehingga metadata ikut dikosongkan walaupun tabel bisnis tetap ada. Migrasi berikutnya mencoba mengulang migrasi pertama dan gagal pada indeks uq_guru_1. Migrasi Zuhur belum dijalankan sehingga kolom dan tabel barunya belum tersedia.

Reset demo sekarang mengecualikan sequelizemeta dan sequelizedata tanpa membedakan huruf besar/kecil. Tes regresi demo-metadata.test.js dimasukkan ke test:unit. Script db:migrate:status tersedia untuk memeriksa riwayat migrasi.

## Pemulihan db_ppsi

- Dibuat database QA referensi dengan 12 migrasi sampai 20261202000100-notification-context.js.
- Kolom, indeks, FK dan CHECK dibandingkan dengan db_ppsi. Nama beberapa indeks berbeda tetapi komposisi dan sifat unik setara. Kolom tambahan opsional lampiran_laporan_pelanggaran.ukuran dipertahankan.
- Dibuat cadangan SQL dan lampiran lokal sebelum mengubah metadata: C:\Davyd\ProjectPPSI\backend\storage\backups\db_ppsi\2026-12-02T12-38-57-278Z.
- Dipulihkan 12 nama migrasi yang strukturnya sudah terverifikasi; kemudian dijalankan migrasi Zuhur yang tertunda. Jumlah migrasi selesai menjadi 13.
- Semua jumlah baris tabel lama sama sebelum/sesudah pemulihan. Siswa tetap 180, orang tua 160. Tidak ada DROP/reset atau seed ulang. Tabel peserta Zuhur baru masih kosong; sesi historis tidak dibackfill.
- Pembacaan koleksi badge pada database utama berhasil, menghasilkan 24 level. Tes regresi metadata lulus.

Laporan jumlah per tabel sebelum/sesudah berada dalam migration-recovery.json di folder cadangan. Database QA referensi: sim_admin_schema_baseline_mx642bkk_qa. Pemeriksaan struktur tersimpan di output/pengujian/internal/migration-baseline-comparison.json dan migration-baseline-verified.json pada workspace PPSI.

## Langkah pengguna

Restart backend setelah pemulihan. Tidak perlu menghapus database, mengulang seeder, atau menghapus tabel SequelizeMeta. Untuk memeriksa status, jalankan npm run db:migrate:status dari backend. Semua 13 migrasi harus berstatus up. Lengkapi agama dan jenis kelamin siswa melalui Admin sebelum membuka sesi Zuhur baru.
