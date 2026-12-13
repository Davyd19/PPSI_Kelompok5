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

## Rilis berikutnya dari `main`

GitHub Actions `checks.yml` menguji backend, web, dan mobile. `admin-database.yml` menguji migrasi serta integrasi pada MySQL QA. Keduanya adalah **CI**. Perubahan di GitHub belum otomatis diterapkan ke EC2. Perintah berikut memasang alat rilis manual untuk pengguna `ubuntu` tanpa membuka SSH bagi GitHub Actions:

```bash
cd /srv/sim-kesiswaan
git fetch origin main
git show origin/main:deploy/release-ec2.sh > /tmp/sim-kesiswaan-release
sudo install -m 755 /tmp/sim-kesiswaan-release /usr/local/bin/sim-kesiswaan-release
rm /tmp/sim-kesiswaan-release
```

Lakukan pemasangan itu lagi jika `deploy/release-ec2.sh` berubah. Setelah perubahan lokal di-push ke `main` dan **kedua workflow untuk commit yang sama telah lulus**, jalankan satu perintah di terminal EC2:

```bash
sim-kesiswaan-release
```

Alat rilis memeriksa hasil CI GitHub untuk commit `origin/main`, perubahan Git lokal, ruang disk, dan kesehatan API sebelum mengubah aplikasi. Jika perubahan hanya ada di `mobile/` atau dokumentasi, alat ini tidak membangun ulang web/API. Jika ada perubahan web/API, dependensi dan build web disiapkan di direktori sementara. Build web dan dependensi backend lama disimpan dengan akhiran `prev-<waktu>-<commit>`; bila pemeriksaan pascarilis gagal, alat mencoba mengembalikannya secara otomatis. Setelah berhasil, periksa situs dari jaringan luar dan uji alur masuk tiap peran yang terkait perubahan.

Alat rilis **menolak perubahan pada migrasi database serta konfigurasi Nginx/systemd**. Perubahan tersebut membutuhkan prosedur tersendiri. Karena database sekarang hanya berisi data fiktif dan pemilik proyek memilih tanpa backup database, alat rilis biasa tidak melakukan backup atau migrasi. Jangan mengulang seeder presentasi pada database yang sudah berisi data. Untuk data sekolah nyata, tentukan backup database dan lampiran di luar EC2 serta uji pemulihannya sebelum rilis yang mengubah skema.

Untuk memeriksa rilis yang aktif dan layanan:

```bash
git -C /srv/sim-kesiswaan rev-parse --short HEAD
systemctl is-active sim-kesiswaan
curl -fsS http://127.0.0.1:3000/api/v1/health
curl -fsS https://sim-kesiswaan.my.id/api/v1/health
sudo journalctl -u sim-kesiswaan -n 30 --no-pager
```

Respons health normal memuat `status: ok` dan `database: connected`. Jika gangguan ditemukan setelah pemeriksaan awal berhasil, hentikan layanan untuk perubahan backend, kembalikan commit sebelumnya yang dicetak alat rilis dengan `git checkout --detach <commit-sebelumnya>`, kembalikan direktori `dist-prev-*` dan `node_modules-prev-*` yang sesuai, lalu mulai layanan dan uji health lagi. Jangan menebak folder berdasarkan waktu bila ada beberapa rilis; simpan keluaran setiap rilis. Prosedur ini mengembalikan **kode dan build**, bukan perubahan data. Rilis dengan migrasi sudah ditolak oleh alat rilis biasa.

## Domain dan pemeliharaan

Instance sekarang memakai public IPv4 yang ditetapkan otomatis. Setelah instance dihentikan dan dinyalakan lagi, periksa alamat IPv4 pada halaman EC2; jika berubah, perbarui **A record** `sim-kesiswaan.my.id` di SumoPod. Tunggu propagasi DNS, lalu periksa halaman HTTPS dan health API. Pastikan port 22 hanya dapat diakses dari IP pengelola serta port 80/443 terbuka; port 3000 dan 3306 tetap lokal. Periksa pembaruan sertifikat dengan `sudo certbot renew --dry-run` dan jadwalnya melalui `systemctl list-timers`.

Periksa ruang disk dengan `df -h /srv/sim-kesiswaan`, status API dengan `systemctl status sim-kesiswaan`, log API dengan `journalctl -u sim-kesiswaan`, serta log Nginx di `/var/log/nginx/`. Build lama tidak dihapus otomatis; hapus hanya setelah memastikan rilis baru stabil dan memilih folder yang benar. Perubahan mobile saja memerlukan build APK/IPA baru dan pemasangan pada perangkat; rilis EC2 tidak mengganti aplikasi yang sudah terpasang.

Notifikasi saat aplikasi mobile benar-benar ditutup belum berupa push dari server. Aplikasi mengambil notifikasi melalui API ketika berjalan, sehingga rilis web/API tidak menjanjikan pop-up sistem pada ponsel yang aplikasinya tertutup.

## Cadangan opsional dan akhir presentasi

Saat ini belum ada backup database terjadwal karena seluruh data server masih fiktif. Jika hendak mempertahankan kondisi presentasi yang sudah berubah, hentikan sementara API, jalankan `npm run db:backup -- --database=sim_kesiswaan` dari `backend`, lalu salin **seluruh** folder backup ke luar EC2. Manifest mencakup dump SQL, foto, bukti, dan lampiran dari `backend/storage` maupun `backend/uploads/pelanggaran`. Uji pemulihan pada database QA sebelum mengandalkannya.

Sesudah presentasi, jika data fiktif memang hendak dihapus: hentikan API dan pastikan keputusan penghapusan telah disetujui, **drop hanya database AWS `sim_kesiswaan`**, buat ulang database kosong dengan hak akses yang sama, lalu jalankan migrasi. Buat Admin awal memakai sandi baru dalam berkas 0600 di luar repo dengan variabel `BOOTSTRAP_PASSWORD_FILE`, kemudian jalankan `npm run db:bootstrap:admin -- --database=sim_kesiswaan` dan hapus berkas sandinya. Perintah bootstrap menolak database yang sudah berisi data bisnis. Jangan menjalankan langkah penghapusan ini pada database lokal.
