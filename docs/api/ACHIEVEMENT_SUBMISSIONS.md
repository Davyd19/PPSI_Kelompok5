# Pengajuan prestasi individu non-ekskul

Pengajuan terpisah dari `portofolio`; hanya persetujuan Kesiswaan membentuk prestasi resmi. Tim dan ekskul tetap memakai pencatatan staf yang ada. Semua endpoint diautentikasi, mengirim `Cache-Control: no-store`, dan memakai amplop `{data, meta?}`.

## Siswa mobile

| Metode | Path setelah `/api/v1` | Fungsi |
|---|---|---|
| POST | `/student/achievement-submissions` | Buat draf idempoten |
| GET | `/student/achievement-submissions` | Daftar sendiri; `page`, `status`, `q`; 25 baris/halaman |
| GET | `/student/achievement-submissions/:id` | Detail milik sendiri |
| PATCH | `/student/achievement-submissions/:id` | Ubah data draf |
| POST | `/student/achievement-submissions/:id/attachment` | Unggah/ganti satu foto bukti draf |
| GET | `/student/achievement-submissions/:id/attachment` | Unduh bukti sendiri |
| POST | `/student/achievement-submissions/:id/submit` | Kirim draf; body `{}` |

Pembuatan draf menerima UUID v4 `client_request_id`, `judul` (1–191), `tanggal` (YYYY-MM-DD valid, tidak di masa depan WIB), `tingkat_prestasi`, `hasil_prestasi` (1–191), dan `deskripsi` opsional (maksimal 16.000 karakter). Tingkat: SEKOLAH, KECAMATAN, KOTA, PROVINSI, NASIONAL, INTERNASIONAL. PATCH menerima hanya lima atribut data prestasi, bukan identitas permintaan. Identitas peserta, pemeriksa, status, portofolio dan periode ekskul tidak diterima dari klien.

UUID disimpan unik per siswa. Pengulangan POST dengan UUID sama mengembalikan pengajuan yang sama tanpa menimpa data; perubahan dilakukan melalui PATCH jika masih DRAF. Jika respons kirim terputus, baca status atau ulangi submit pada ID yang sama. Tidak membuat draf baru untuk mengulang unggahan yang gagal.

Unggahan berupa body biner `image/jpeg`, `image/png`, atau `application/octet-stream`, maksimal 5 MB. Server memeriksa format aktual, maksimum 16 juta piksel/satu halaman, memproses ulang JPEG dengan sisi maksimal 2400 px tanpa metadata, dan menyimpan satu bukti privat. Respons hanya metadata aman/`has_attachment`, bukan lokasi storage. Unduhan berupa attachment dengan `private,no-store` dan `nosniff`.

Transisi `DRAF → MENUNGGU` memerlukan satu bukti tersimpan. Pengulangan submit mengembalikan status sekarang. Setelah dikirim, data/bukti tidak dapat diubah. Pengajuan milik siswa lain menghasilkan 404; jenis akun/platform lain 403. Status DRAF/MENUNGGU/DITERIMA/DITOLAK tersedia pada daftar sendiri. Data belum disetujui tidak masuk statistik atau badge.

## Kesiswaan web

| Metode | Path setelah `/api/v1` | Fungsi |
|---|---|---|
| GET | `/kesiswaan/achievement-submissions` | Antrean dan riwayat; `page`, `status`, `q` pada judul/nama/NISN |
| GET | `/kesiswaan/achievement-submissions/:id` | Detail yang sudah dikirim |
| GET | `/kesiswaan/achievement-submissions/:id/attachment` | Unduh bukti privat |
| POST | `/kesiswaan/achievement-submissions/:id/decision` | Putuskan pengajuan |

Body keputusan: `{keputusan: "TERIMA" | "TOLAK", catatan?: string}`. Catatan maksimal 1.000 karakter, wajib untuk penolakan. Kesiswaan tidak membaca draf siswa; Admin/Guru/Pembina/Orang Tua tidak memperoleh endpoint pemeriksaan ini.

Persetujuan mengunci konteks dan secara atomik membuat portofolio AKTIF non-ekskul, satu peserta pemohon, metadata lampiran yang merujuk bukti immutable, keputusan, audit dan notifikasi. Pencatat adalah Kesiswaan pelaku sebenarnya. Pengulangan keputusan sama idempoten; keputusan berlawanan atau status belum MENUNGGU menghasilkan 409. Kegagalan transaksi tidak meninggalkan prestasi/keputusan/notifikasi sebagian. Catatan keputusan ditampilkan kepada pemohon.

Badge dihitung setelah commit. Metadata `badge_recalculation` bernilai `complete`, `pending`, atau `not_needed`; nilai pending tidak membatalkan keputusan dan bukan alasan membuat prestasi ulang. Notifikasi siswa bertujuan `PENGAJUAN_PRESTASI` dengan ID pengajuan; detail tetap memeriksa pemilik.

## Kompatibilitas dan data lama

`POST /student/achievements/submit` mengembalikan **410 CLIENT_UPDATE_REQUIRED** tanpa menulis portofolio. Backend/migrasi harus tersedia sebelum web/mobile baru. Prestasi lama tidak dipindah/dibatalkan otomatis; peninjauan harus berdasarkan bukti, bukan tebakan dari guru pencatat atau tanggal.

Status/provenance pengajuan disimpan dalam migrasi tambahan; tidak mengubah migrasi lama, akun, atau data historis. Menyetujui prestasi bukan verifikasi badge manual.
