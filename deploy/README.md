# Deploy presentasi pada satu EC2 Ubuntu

Server ini memakai MySQL lokal, satu proses API, dan web hasil build. Data presentasi adalah data fiktif pada tabel aplikasi biasa; tidak ada mode login demo. Jangan memindahkan `.env` atau database lokal ke EC2.

## Sebelum instalasi

1. Siapkan nama host yang mengarah ke IPv4 EC2. HTTPS memerlukan nama host tersebut; jika IP EC2 berubah, perbarui DNS. Buka hanya port 22 dari IP pengelola serta port 80 dan 443 dari internet. Jangan buka port 3000 atau 3306.
2. Pasang Node.js >=22.12, MySQL 8, Nginx, Certbot, Git, dan `mysqldump`. Buat database UTF-8 `sim_kesiswaan` serta pengguna MySQL `sim_kesiswaan` dengan akses hanya ke database itu. Simpan sandinya secara pribadi.
3. Checkout repo di `/srv/sim-kesiswaan` dengan pemilik direktori `ubuntu`. Siapkan ruang disk dan cara menyalin backup ke luar EC2; disk instance bukan satu-satunya tempat cadangan.

## Backend dan data awal

```bash
cd /srv/sim-kesiswaan/backend
npm ci --omit=dev
cp .env.production.example .env
chmod 600 .env
```

Isi `CORS_ORIGINS=https://NAMA_HOST`, `DB_PASSWORD`, dan `AUTH_SECRET` acak minimal 32 karakter. Pertahankan `NODE_ENV=production`, `HOST=127.0.0.1`, dan `DB_HOST=127.0.0.1`. Nilai `AUTH_SECRET` dapat dibuat dengan `openssl rand -hex 48`. Jangan gunakan sandi demo lokal yang tertulis dalam dokumentasi.

```bash
npm run db:migrate
npm run db:check
```

Untuk **pengisian pertama** database kosong, buat sandi presentasi kuat di berkas luar repo tanpa menuliskannya di riwayat shell:

```bash
mkdir -p ~/.config/sim-kesiswaan
chmod 700 ~/.config/sim-kesiswaan
umask 077
read -r -s -p 'Sandi akun presentasi: ' sim_seed_password; printf '\n'
printf '%s' "$sim_seed_password" > ~/.config/sim-kesiswaan/presentation-password
unset sim_seed_password
export PRESENTATION_PASSWORD_FILE="$HOME/.config/sim-kesiswaan/presentation-password"
npm run db:seed:presentation -- --database=sim_kesiswaan
rm -f "$PRESENTATION_PASSWORD_FILE"
unset PRESENTATION_PASSWORD_FILE
```

Simpan sandi itu secara pribadi. Daftar login tanpa sandi tersedia di `backend/storage/demo/sim_kesiswaan/akun-demo.csv`. Seeder menolak database berisi data dan backend yang sedang aktif. Jika gagal setelah sebagian data masuk, periksa penyebab dan pulihkan dari cadangan; jangan menjalankan seed berulang kali pada database yang sama.

## Web dan proses server

```bash
cd /srv/sim-kesiswaan/frontend_web
npm ci
cp .env.production.example .env.production
npm run lint
npm run build
```

Salin `deploy/sim-kesiswaan.service` ke `/etc/systemd/system/` dan `deploy/sim-kesiswaan.nginx.conf` ke `/etc/nginx/sites-available/sim-kesiswaan`. Ganti `YOUR_HOSTNAME` dalam konfigurasi Nginx, aktifkan situs, lalu jalankan `nginx -t`. Mulai layanan API dengan `systemctl daemon-reload`, `systemctl enable --now sim-kesiswaan`, dan muat ulang Nginx. Terbitkan sertifikat HTTPS untuk nama host itu dengan Certbot Nginx **sebelum** membagikan alamat login. Periksa `https://NAMA_HOST/api/v1/health`; hasil normal adalah `status: ok` dan `database: connected`.

Web memakai `/api/v1` pada host yang sama. Untuk APK yang digunakan dari jaringan luar, build dengan `--dart-define=API_BASE_URL=https://NAMA_HOST/api/v1`. Jangan distribusikan APK yang masih menunjuk `10.0.2.2` atau localhost.

## Backup dan akhir presentasi

Untuk pembaruan kode berikutnya, buat backup terverifikasi sebelum migrasi. Jalankan `npm run db:migrate` dari `backend` sebelum memulai API versi baru yang memakai hibah peran atau identitas login global, lalu build web dan restart layanan. Migrasi identitas login memeriksa username yang bentrok antartipe akun dan akan berhenti sebelum mengubah skema bila ditemukan. Jangan menimpa `.env`, mengulang seeder presentasi, atau menganggap push GitHub otomatis memperbarui EC2; alur CI/CD belum dipasang. Uji alur pada database QA terpisah sebelum penerapan ke server.

Notifikasi saat aplikasi mobile benar-benar ditutup masih belum berupa push dari server. Saat ini aplikasi mengambil notifikasi melalui API ketika berjalan, sehingga pembaruan kode ini tidak dapat menjanjikan pop-up sistem di ponsel yang aplikasinya tertutup.

Hentikan sementara API sebelum reset. Jalankan `npm run db:backup -- --database=sim_kesiswaan` dari backend, lalu salin **seluruh** folder backup yang ditampilkan ke luar EC2. Manifest mencakup dump SQL, foto, bukti, dan lampiran dari `backend/storage` maupun `backend/uploads/pelanggaran`. Uji pemulihan pada database QA sebelum mengandalkan backup.

Sesudah presentasi, jika data fiktif memang hendak dihapus: hentikan API, buat dan salin backup, **drop hanya database AWS `sim_kesiswaan`**, buat ulang database kosong dengan hak akses yang sama, lalu jalankan migrasi. Buat Admin awal memakai sandi baru dalam berkas 0600 di luar repo dengan variabel `BOOTSTRAP_PASSWORD_FILE`, kemudian jalankan `npm run db:bootstrap:admin -- --database=sim_kesiswaan` dan hapus berkas sandinya. Perintah bootstrap menolak database yang sudah berisi data bisnis. Jangan menjalankan langkah penghapusan ini pada database lokal.
