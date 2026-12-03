# Delegasi tugas ekstrakurikuler

## Pembaruan database

Dari folder backend jalankan `npm run db:migrate`, kemudian jalankan ulang backend. Migrasi `20261130000100-ekskul-delegation.js` menambah tiga tabel dan FK pelaku siswa; tidak memerlukan DROP/reset atau seed ulang. Migrasi telah diuji pada database QA kosong dan database QA versi lama berisi presensi guru. Kolom pelaku lama dipertahankan.

## Penugasan oleh guru Pembina

Prefix `/api/v1/pembina`; autentikasi mobile guru dengan penugasan Pembina aktif pada ekskul terkait.

| Metode dan route | Fungsi |
|---|---|
| GET `/pertemuan/:id/penanggung-jawab` | Riwayat penanggung jawab pertemuan, anggota dan guru pemberi tugas |
| POST `/pertemuan/:id/penanggung-jawab` | Body `{id_keanggotaan}`; menunjuk anggota atau mengganti penanggung jawab sebelumnya dalam satu transaksi |
| POST `/pertemuan/:id/penanggung-jawab/cabut` | Body `{id_penugasan}`; mengakhiri penugasan yang dipilih, bukan penggantinya jika dialog lama dipakai |
| GET `/kegiatan/:id/pengurus-pendaftaran` | Riwayat pengurus pada periode ekskul |
| POST `/kegiatan/:id/pengurus-pendaftaran` | Body `{id_keanggotaan}`; tambah pengurus aktif |
| POST `/pengurus-pendaftaran/:id/cabut` | Akhiri tugas pengurus |

Satu penanggung jawab siswa aktif per pertemuan; beberapa pengurus pendaftaran diperbolehkan. Duplikasi aktif pada konteks yang sama ditolak 409. Anggota harus aktif pada ekskul/periode yang sama. Untuk pertemuan, masa keanggotaan harus mencakup tanggal pertemuan. Pertemuan selesai/dibatalkan tidak menerima penanggung jawab baru. Guru tetap dapat mengelola pertemuan dan mencabut tugas.

Respons pendaftaran Pembina ditambah `tinjauan`, berisi riwayat rekomendasi, catatan, waktu dan nama pemeriksa. Keputusan akhir tetap endpoint Pembina yang lama; rekomendasi tidak mengubah status pendaftaran maupun keanggotaan.

## Tugas pada akun siswa

Prefix `/api/v1/student/ekskul-tugas`; autentikasi mobile Siswa. Tidak menambahkan primary_role atau pemilih peran.

| Metode dan route | Fungsi |
|---|---|
| GET `/` | `{pertemuan: [...], pendaftaran: [...]}` yang dapat diakses siswa saat ini |
| GET `/pertemuan/:id` | Agenda dan roster presensi pertemuan yang ditugaskan |
| POST `/pertemuan/:id/buka` | Buka presensi pada tanggal pertemuan |
| POST `/pertemuan/:id/tutup` | Tutup presensi; kosong tetap Belum Diisi |
| PUT `/pertemuan/:id/presensi` | Pencatatan manual termasuk diri sendiri; body sama dengan Pembina |
| GET `/periode/:id/pendaftaran` | Daftar pendaftar serta tinjauan pada periode tugas pengurus |
| POST `/pendaftaran/:id/tinjauan` | Body `{rekomendasi: "TERIMA" atau "TOLAK", catatan: "..."}` |

Body presensi: `{presensi: [{id_keanggotaan, status_kehadiran, keterangan?}]}`; 1–200 anggota unik. Pilihan status HADIR/IZIN/SAKIT/ALFA. Siswa hanya mencatat selama DIBUKA; perubahan catatan yang sudah ada memerlukan keterangan. Setelah DITUTUP, koreksi hanya guru. Anggota pertemuan harus sah pada tanggalnya. Tidak ada endpoint QR atau keputusan penerimaan bagi siswa.

Tinjauan wajib memiliki catatan 1–2000 karakter, hanya selama MENUNGGU dan bukan pendaftaran sendiri. Pengubahan rekomendasi membuat baris tinjauan baru. Daftar siswa hanya memuat identitas minimal pendaftar dan rekomendasi; tidak memuat kredensial, kontak pribadi, atau data BK.

Tanpa sesi: 401; salah platform/peran, tugas dicabut, akun/keanggotaan/konteks tidak aktif: 403; data tidak ditemukan: 404; status tidak mengizinkan/duplikasi: 409; isian salah: 422. Setiap permintaan memeriksa kewenangan terbaru. Pengakhiran anggota sekaligus mengakhiri tugas dengan audit; bergabung kembali memerlukan penugasan baru.

## Identitas pelaku dan kompatibilitas

Presensi menyimpan tepat satu dari `id_guru_pencatat` atau `id_siswa_pencatat`. Pembukaan/penutupan memakai pasangan FK guru/siswa sesuai pelaku dan waktu tindakannya. Server menentukan pelaku dari sesi; ID dari body tidak menentukan pencatat. Perubahan guru atas catatan siswa mengganti pelaku terkini, sementara riwayat sebelum/sesudah tetap pada audit.

Daftar agenda Admin/Pembina ditambah `penanggung_jawab` (atau null) berisi ID penugasan, ID siswa, nama, dan `berlaku`. Web hanya membacanya. Seluruh route lama tetap tersedia. Tidak mengubah sumber perhitungan badge atau aturan unik presensi.

## Pemeriksaan

### Konteks ekskul/periode nonaktif

Guru dengan akun dan penugasan Pembina aktif tetap dapat membaca riwayat, menutup presensi yang sudah dibuka, serta mengoreksi baris presensi yang sudah ada dengan alasan dan audit. Pembukaan baru dan pengisian awal anggota yang belum tercatat ditolak `403 INACTIVE_CONTEXT`. Satu batch yang memuat pengisian awal terlarang dibatalkan seluruhnya. Siswa penerima delegasi tetap memerlukan ekskul dan periode aktif untuk seluruh akses tugas.

Respons daftar pertemuan Pembina dan detail presensi menyertakan `konteks_aktif`. Pemeriksaan konteks dan mutasi memakai transaksi serta penguncian periode/ekskul; klien wajib menampilkan batasan ini, dan backend tetap menjadi penentu kewenangan.

Gunakan database QA `sim_admin_*_qa` yang sudah dimigrasi dan di-seed:

```powershell
npm run test:ekskul-delegation
npm run test:admin-ekskul
```

Flutter: `flutter analyze` dan `flutter test test/ekskul_delegation_test.dart`. Widget test tidak menggantikan pengujian perangkat. APK tetap dibangun oleh pengembang.
