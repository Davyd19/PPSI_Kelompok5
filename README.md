# SIM Kesiswaan — SMAN 12 Padang

Sistem informasi untuk mengelola data siswa, presensi, ekstrakurikuler, pelanggaran, pendampingan, prestasi, dan badge otomatis. Portal web digunakan oleh Admin, Kesiswaan, dan Kepala Sekolah; aplikasi mobile digunakan oleh Siswa, Orang Tua, Guru, dan Guru BK, termasuk tugas tambahan Wali Kelas dan Pembina Ekstrakurikuler.

Profil sendiri, foto, ganti sandi, impor Excel siswa, dan monitor aktivitas presensi dijelaskan di [panduan profil dan impor](docs/api/PROFILE_AND_IMPORT.md).

## Teknologi dan struktur proyek

| Folder | Isi |
|---|---|
| `backend/` | Express, Sequelize, migrasi dan seeder MySQL |
| `frontend_web/` | React dan Vite |
| `mobile/` | Flutter |
| `docs/` | Aturan sistem, API, desain, dan panduan kerja tim |

## Persyaratan

- Node.js **22.12 atau lebih baru** beserta npm.
- MySQL **8.4**, misalnya melalui Laragon, serta phpMyAdmin atau klien MySQL lainnya.
- Flutter dengan Dart yang memenuhi `sdk: ^3.11.5` pada [pubspec.yaml](mobile/pubspec.yaml).
- Android Studio dan emulator/perangkat Android untuk menjalankan mobile. iOS memerlukan macOS dan Xcode.

Perintah berikut menggunakan **PowerShell**. Awali setiap bagian dari folder utama repository. Jalankan backend, web, dan mobile pada terminal terpisah.

## Instalasi pertama

### 1. Siapkan database dan backend

Nyalakan MySQL, lalu buat database kosong bernama **`db_ppsi`** melalui phpMyAdmin.

```powershell
cd backend
npm ci
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

Buka `backend/.env`, lalu sesuaikan `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, dan `DB_PASSWORD` dengan MySQL di komputer Anda. Gunakan `DB_NAME=db_ppsi`.

Buat nilai `AUTH_SECRET` dengan perintah berikut, lalu salin hasilnya ke `AUTH_SECRET` pada `.env`:

```powershell
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

Setelah konfigurasi selesai:

```powershell
npm run db:check
npm run db:migrate
npm run db:seed:demo
npm run dev
```

Backend secara bawaan berjalan di **http://localhost:3000**. Pemeriksaan aplikasi tersedia melalui **http://localhost:3000/api/v1/health**.

Akun Admin demo: **admin**, sandi **Sekolah2026!**.

Seeder demo menyiapkan 180 siswa dan data sekolah fiktif yang terintegrasi. Daftar akun, kata sandi demo, dan prosedur reset dengan backup ada di [panduan demo sekolah](docs/development/DEMO_SCHOOL.md). Seed demo hanya mengisi database kosong; pada database yang sudah berisi data, cukup jalankan migrasi tambahan dan jangan jalankan reset kecuali memang ingin mengganti seluruh datanya. Seeder development untuk pengujian otomatis tetap tersedia terpisah melalui `npm run db:seed:development`; lihat [akun pengujian](docs/development/EXAMPLE_ACCOUNTS.md).

### 2. Jalankan web

Buka terminal baru dari folder utama repository:

```powershell
cd frontend_web
npm ci
if (!(Test-Path .env)) { Copy-Item .env.example .env }
npm run dev
```

Pastikan `frontend_web/.env` berisi alamat API backend:

```dotenv
VITE_API_BASE_URL=http://localhost:3000/api/v1
```

Buka alamat yang dicetak terminal Vite, biasanya **http://localhost:5173**. Jika port web berubah, sesuaikan `CORS_ORIGINS` pada `backend/.env`. Jalankan ulang server setelah mengubah `.env`.

### 3. Jalankan mobile

Nyalakan emulator Android atau sambungkan perangkat, lalu buka terminal baru dari folder utama repository:

```powershell
cd mobile
flutter pub get
flutter run --dart-define=API_BASE_URL=http://10.0.2.2:3000/api/v1
```

| Perangkat | Alamat API |
|---|---|
| Android emulator | `http://10.0.2.2:3000/api/v1` |
| HP fisik | `http://<IP-LAN-komputer>:3000/api/v1` |
| iOS simulator | `http://localhost:3000/api/v1` |

Untuk HP fisik, gunakan jaringan yang sama dengan komputer dan pastikan backend dapat diakses melalui port 3000. Konfigurasi bawaan backend memakai `HOST=0.0.0.0`. Jika menjalankan dari Android Studio, tambahkan `--dart-define=API_BASE_URL=...` pada **Additional run args** di konfigurasi Flutter sesuai perangkat.

## Menjalankan kembali dan memperbarui proyek

Setelah instalasi pertama, nyalakan MySQL dan jalankan `npm run dev` dari masing-masing folder backend dan web. Untuk mobile, gunakan perintah `flutter run` di atas.

Setelah mengambil perubahan tim:

- Jalankan `npm ci` pada backend/web jika dependency atau lockfile berubah.
- Jalankan `npm run db:migrate` dari backend untuk menerapkan migrasi baru.
- Jalankan `flutter pub get` dari mobile jika dependency Flutter berubah.

Pertahankan `.env` lokal. Database yang sudah digunakan cukup diperbarui melalui migrasi; tidak perlu di-drop atau di-seed ulang setiap menjalankan aplikasi.

## Pemeriksaan

Jalankan perintah dari folder masing-masing:

| Bagian | Perintah |
|---|---|
| Koneksi database | `npm run db:check` di backend |
| Tes backend | `npm test` di backend |
| Tes web | `npm test` di frontend_web |
| Lint dan build web | `npm run lint` lalu `npm run build` di frontend_web |
| Analisis dan tes Flutter | `flutter analyze` lalu `flutter test` di mobile |

Pengujian integrasi memakai database QA terpisah. Petunjuk pengujian dan kontrak endpoint tersedia pada [dokumentasi API](docs/api/README.md).

## Panduan tim

- [Aturan sistem](docs/SYSTEM_RULES.md) dan [panduan perubahan kode untuk AI](AGENTS.md).
- [Kontrak API](docs/api/README.md) dan [API Admin](docs/api/ADMIN.md).
- [Desain bersama](docs/design/DESIGN.md), [desain web](frontend_web/DESIGN.md), dan [desain mobile](mobile/DESIGN.md).
- [Kerja tim dan penanganan masalah umum](docs/development/README.md).
- [Deploy presentasi pada EC2](deploy/README.md).

Kerjakan fitur pada branch sendiri dan ajukan pull request ke `main`. Jangan commit `.env`, dependency, atau hasil build. Saat menggunakan AI, minta membaca `AGENTS.md`, `docs/SYSTEM_RULES.md`, dan panduan desain platform terkait sebelum mengubah kode.

Data presentasi sekolah: lihat [panduan demo dan akun](docs/development/DEMO_SCHOOL.md). Untuk server publik gunakan prosedur dan sandi terpisah pada panduan deploy; sandi contoh di atas hanya untuk lokal.
