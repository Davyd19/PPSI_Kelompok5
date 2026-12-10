# Aturan sistem SIM Kesiswaan

Dokumen ini menjadi rujukan aturan bisnis bersama tim dan AI. Instalasi ada di [README utama](../README.md), kontrak ada di [API](api/README.md). Jika pengguna menyetujui perubahan aturan, ubah dokumen ini dan kode/pengujian terkait bersama-sama. Jangan menyimpulkan aturan baru dari ilustrasi UI.

## Akun, platform dan tugas

- Guru, Siswa dan Orang Tua memiliki tabel akun masing-masing. Guru memiliki tepat satu peran utama: GURU, GURU_BK, ADMIN, KESISWAAN atau KEPALA_SEKOLAH.
- Admin dan Kepala Sekolah memakai web. Kesiswaan memakai web serta ruang kerja mobile khusus. Siswa, Orang Tua, Guru dan Guru BK memakai mobile.
- Guru BK memperoleh fitur dasar Guru dan fitur BK yang diizinkan. Wali Kelas dan Pembina Ekstrakurikuler merupakan penugasan aktif, bukan akun/peran utama baru.
- Satu akun membuka satu workspace; menu tambahan mengikuti peran utama dan penugasan. Tidak ada pemilih peran setelah login. Akun Guru tidak otomatis mendapat portal Kesiswaan.
- Backend memeriksa status akun, peran dan masa penugasan pada permintaan. Menyembunyikan menu bukan otorisasi.
- Orang Tua hanya melihat anak yang terhubung dalam masa hubungan; Wali Kelas dan Pembina mengikuti kelas/kegiatan yang ditugaskan. Orang Tua yang juga Guru boleh memiliki akun terpisah.
- Login, refresh dan logout memakai API bersama. Logout mencabut sesi perangkat; reset kata sandi/penonaktifan mencabut sesi akun. Seed ulang tidak menimpa sandi/status akun yang sudah ada.
- Data fiktif untuk presentasi diisi ke tabel dan akun biasa, lalu memakai alur login serta kewenangan yang sama. Tidak ada peran, pemilih, endpoint, atau tampilan khusus demo. Sandi presentasi tidak boleh sama dengan sandi contoh lokal dan tidak dicatat di repository.

## Akademik

Tahun ajaran, semester, kelas dan riwayat kelas mempertahankan konteks tanggal. Penugasan dan masa keanggotaan tidak boleh bertumpuk sehingga menimbulkan kewenangan atau keanggotaan aktif ganda. Riwayat tidak dihapus hanya karena siswa pindah kelas atau guru berganti tugas.
Hubungan orang tua–anak dan keanggotaan ekskul baru tetap aktif tanpa tanggal selesai. Tanggal mulai dicatat otomatis; pengakhiran memakai aksi khusus dengan alasan dan riwayat, bukan masa berlaku yang dijadwalkan. Ketika tahun ajaran baru diaktifkan, periode ekskul dibuat dengan pendaftaran tertutup; anggota serta pembina yang masih memiliki masa terbuka dari tahun sebelumnya dilanjutkan secara idempoten. Riwayat lama dengan tanggal akhir yang sudah terisi tidak diteruskan otomatis dan perlu ditinjau Admin. Tahun lama tetap dapat dibaca untuk laporan.

## Presensi sekolah

- Sesi PAGI berlaku bagi seluruh siswa; sesi ZUHUR baru hanya untuk siswa Muslim. Roster mengikuti riwayat kelas dan snapshot kepesertaan Zuhur pada pembukaan sesi. Tidak ada cakupan kelas khusus sesi.
- Satu sesi per tanggal dan jenis. Guru/Guru BK membuat satu QR untuk seluruh siswa. **Kode QR yang ditampilkan berganti setiap 20 detik** (diturunkan dari rahasia server dan nomor periode, tanpa penulisan database per pergantian) agar foto QR tidak dapat disebar. Server menerima kode periode sekarang dan satu periode sebelumnya (toleransi pergantian), sehingga satu kode berlaku paling lama ±40 detik. Kode statis lama dan kode yang lebih tua ditolak. Rahasia sesi tetap sama saat jadwal diedit. QR tidak dapat diunduh sebagai gambar.
- Waktu QR ditetapkan dengan **jam mulai dan jam tutup WIB pada tanggal sesi**. Server menerima scan jika `mulai <= waktu_server < tutup`, sesi masih terbuka dan siswa berhak. Sebelum mulai dan pada/setelah tutup, scan ditolak.
- Setiap scan yang diterima menghasilkan HADIR. Tidak ada TERLAMBAT untuk pencatatan atau koreksi baru. Data TERLAMBAT lama tetap terbaca dalam riwayat, rekap dan versi aturan lama; tidak dikonversi diam-diam.
- Kedaluwarsa QR menutup akses scan. Khusus sesi ZUHUR baru, peserta yang belum tercatat diisi TIDAK_SALAT otomatis. Guru tetap dapat mencatat/koreksi manual, termasuk setelah QR berakhir.
- Guru/Guru BK aktif dapat mengubah jam mulai/tutup sesi hari ini yang masih terbuka, termasuk mengaktifkan QR kedaluwarsa. Tanggal dan jenis sesi tidak diubah. Sesi DITUTUP tidak dibuka ulang.
- Perubahan jadwal mencatat pelaku serta nilai sebelum/sesudah dalam audit. Tidak mengubah presensi yang sudah tersimpan atau aturan badge lama.
- Pilihan manual: HADIR, IZIN, SAKIT, ALFA, serta PENGECUALIAN_SAH dan TIDAK_SALAT khusus Zuhur. Koreksi memerlukan alasan dan audit.
- Tidak ada catatan berarti BELUM_DIISI, bukan Alfa otomatis; pengecualian eksplisit adalah pengisian TIDAK_SALAT ketika QR sesi ZUHUR baru berakhir. Satu siswa maksimal satu catatan per sesi. Pengecualian sah Zuhur dipisahkan dari ketidakhadiran.
- Kolom batas_tepat_waktu dipertahankan sebagai data legacy, tidak menentukan status pencatatan baru.

## Ekstrakurikuler dan portofolio

- Kegiatan mempunyai periode tahun ajaran, pembina, pendaftaran, keanggotaan dan masa aktif. Siswa boleh mengikuti beberapa ekskul; satu kegiatan dapat memiliki beberapa pembina.
- Siswa mengajukan pendaftaran; Pembina memeriksa sesuai penugasan dan kapasitas jika ditetapkan. Persetujuan dan pembentukan masa aktif dilakukan konsisten dalam transaksi.
- Pertemuan bertanggal menyimpan status sesi presensi. **Presensi manual oleh guru Pembina atau anggota yang ditugaskan**; pengisian massal menampilkan Hadir sebagai draf untuk anggota yang belum tercatat dan baru disimpan setelah tinjauan. Tidak ada QR ekskul. Siswa biasa tidak mencatat presensi sendiri; anggota yang ditunjuk boleh mencatat peserta termasuk dirinya pada pertemuan tugasnya.
- Pencatatan awal hanya pada sesi terbuka. Koreksi catatan yang sudah ada dapat dilakukan setelah ditutup dengan alasan dan riwayat. Penutupan tidak mengisi Alfa otomatis.
- Satu catatan per keanggotaan–pertemuan; masa keanggotaan harus mencakup tanggal pertemuan.
- Portofolio menyimpan kegiatan atau prestasi, dapat mempunyai beberapa peserta dan lampiran. Prestasi dapat individu/tim dan boleh di luar ekskul. Pengunggahan/unduhan tetap memeriksa kewenangan.

## Pelanggaran dan pendampingan

- Laporan kejadian diperiksa satu per satu dan merujuk versi aturan pada tanggal kejadian. Aturan yang sudah dipakai tidak ditimpa; perubahan ketentuan dibuat sebagai versi baru.
- Beberapa laporan siswa yang sama dapat menjadi bahan satu PenangananSiswa. Pendampingan juga boleh dibuka tanpa laporan pelanggaran.
- Rencana konseling terpisah dari pelaksanaan. Asesmen, konseling, tindak lanjut, usulan dan keputusan tersimpan sebagai riwayat dengan konteks yang sah.
- Catatan internal BK hanya untuk pihak BK yang berwenang. Pihak lain memperoleh ringkasan yang diizinkan, bukan isi internal.
- Eskalasi dapat disetujui, ditolak atau diminta revisi. Cegah keputusan akhir ganda dengan transaksi/penguncian. Persetujuan eskalasi tidak otomatis menutup penanganan atau mencatat rujukan.
- Tidak ada akumulasi poin atau sanksi otomatis.

## Badge, notifikasi dan audit

- Badge diberikan otomatis dari presensi sekolah, presensi ekskul, prestasi, portofolio kegiatan, masa keanggotaan ekskul, atau hari tanpa pelanggaran terverifikasi. Tidak ada pemberian atau verifikasi manual.
- Satu syarat terstruktur per level. Pilihan cara hitung mengikuti katalog backend. Progres dihitung dari sumber; pencapaian disimpan unik per siswa–level. Perubahan aturan berlaku semester berikutnya; versi lama tetap menjadi dasar pencapaian lama. Badge baru boleh menghitung semester berjalan sejak awal semester.
- Hitungan beruntun menggunakan sesi yang berlaku, melewati pengecualian sah; data belum diisi menghasilkan progres sementara. Koreksi dapat menonaktifkan/mengaktifkan kembali pencapaian yang sama dengan audit.
- Aturan baru tidak menawarkan TERLAMBAT; versi historis tidak diubah hanya karena aturan presensi baru.
- Satu notifikasi dapat mempunyai banyak penerima dengan waktu baca masing-masing. Audit merekam pelaku, tindakan, alasan dan perubahan atribut; tidak merekam sandi, hash atau token mentah.

### Perhitungan sumber tambahan

- Prestasi dan kegiatan menghitung catatan portofolio berbeda yang memiliki siswa sebagai peserta, bukan jumlah lampiran atau jumlah rekan satu tim.
- Keanggotaan menghitung ekskul berbeda dengan masa aktif yang beririsan dengan periode; pengajuan menunggu/ditolak tidak dihitung.
- Persentase kehadiran hanya dinilai untuk semester penuh setelah semester selesai, setidaknya satu sesi yang berlaku, tanpa catatan Belum Diisi. Pengecualian sah dikeluarkan dari penyebut.
- Badge kedisiplinan memakai target jumlah hari kalender penuh WIB. Hari berjalan tidak dihitung. Hari tanpa riwayat kelas tidak membentuk pencapaian.
- Pelanggaran terverifikasi memutus rangkaian berdasarkan tanggal kejadian. Penghitungan dapat dimulai kembali hari berikutnya. Laporan ditolak diabaikan, laporan menunggu verifikasi membuat rentang terkait sementara.
- Pelanggaran setelah periode pencapaian tidak menghapus pencapaian sah sebelumnya. Verifikasi terlambat pada periode bukti menyebabkan penghitungan ulang dan audit, termasuk pencabutan jika memang tidak lagi memenuhi syarat.
- Catatan internal BK/konseling tidak menjadi sumber badge. Tidak ada logika SQL atau ekspresi bebas yang dapat diketik Admin.
- Ikon memakai katalog 24 kode yang sama pada web dan mobile. Kode lama yang tidak dikenali ditampilkan dengan ikon medal bawaan tanpa mengubah data historis.

## Implementasi dan tampilan

Sumber skema terkini adalah `backend/src/models/schema.json` beserta migrasi tambahan. Jangan mengasumsikan jumlah tabel selalu tetap. Backend mempertahankan route → controller → model, React dan Flutter memakai komponen bersama. Data kosong, gagal dan fitur belum tersedia harus dinyatakan jujur. Gradien dekoratif diperbolehkan bila konsisten dengan desain; ikon memakai pustaka ikon, bukan emoji.

### Admin terintegrasi

Menu Admin: Beranda, Data Master, Peran & Tugas Guru, Kelas & Akademik, Ekstrakurikuler, Badge. Akun dan hubungan keluarga dikelola dari detail siswa/guru/orang tua; daftar peran tetap tidak menjadi menu pengelolaan baru.

Detail yang dibuka dari beberapa menu memakai proses yang sama. Pembuatan siswa dengan kelas/orang tua opsional, pembuatan akun orang tua bersama hubungan, serta pembuatan badge bersama versi/level bersifat atomik. Kegagalan salah satu bagian membatalkan keseluruhan transaksi.

Tahun ajaran dan semester menjadi konteks tampilan kelas; riwayat lengkap dapat dilihat terpisah. Kelas tidak digandakan per semester. Guru dengan penugasan aktif/terjadwal harus mengakhirinya dahulu sebelum dialihkan ke peran utama yang tidak berwenang mengajar.


## Workspace Kesiswaan terpadu

- Pusat Siswa menjadi titik baca bersama kehadiran, laporan, prestasi dan ringkasan pendampingan. Kesiswaan tidak mengubah akun, kelas, hubungan keluarga atau penugasan dari profil ini.
- Riwayat yang dibagikan memakai proyeksi atribut eksplisit; isi_internal BK tidak dikirim ke browser Kesiswaan. Respons/keputusan resmi tetap terlihat.
- Kesiswaan mengelola prestasi non-ekskul. Prestasi ekskul tetap dikelola Pembina dan hanya dibaca Kesiswaan.
- Pembatalan prestasi memerlukan alasan, mempertahankan peserta/lampiran/riwayat, dan mengubah status_catatan menjadi DIBATALKAN. Prestasi batal tidak termasuk statistik aktif atau sumber badge.
- Koreksi peserta menghitung ulang badge gabungan peserta lama dan baru. Kegagalan proses pascasimpan dilaporkan sebagai pembaruan tertunda; tidak membatalkan penyimpanan atau mendorong pembuatan catatan ganda.
- Versi aturan berlaku/digunakan tidak dapat diedit/dihapus; versi mendatang yang belum digunakan boleh dikelola tanpa rentang bertumpuk. Kategori baru dan aturan awal dapat dibuat sekaligus dalam satu transaksi.
- Bukti laporan KS bersifat privat, PDF/JPEG/PNG maksimum 5 MB dengan validasi isi, hanya ditambahkan oleh pelapor sebelum verifikasi. Kegagalan unggah diulang pada catatan tersimpan yang sama.

## Sesi web

Sesi Admin, Kesiswaan dan Kepala Sekolah berakhir setelah 30 menit tanpa interaksi pengguna. Web memperpanjang token/sesi melalui POST /auth/keep-alive saat ada aktivitas nyata, paling sering sekali per menit. Polling data tidak memperpanjang sesi. Token tetap di memori; refresh halaman meminta login lagi. Mobile tetap memakai token akses 15 menit dan refresh token dengan batas sesi 30 hari. Tidak diperlukan migrasi database.

### Pengelolaan ekskul Admin

Ekskul adalah identitas seperti Pramuka; pertemuan adalah agenda bertanggal di dalam periode tahun ajaran ekskul. Detail Admin menggabungkan informasi, pilihan tahun ajaran, pembina, agenda dan anggota. Periode yang belum tersedia dibuat secara eksplisit, bukan otomatis saat dibuka.

Admin dapat membuat, mengubah dan membatalkan agenda. Pembina tetap mengelola informasi yang diizinkan, pendaftaran, anggota, agenda serta presensi manual melalui mobile sesuai penugasan. Admin hanya membaca anggota; tidak memutuskan pendaftaran atau mencatat/membuka/menutup presensi.

Tanggal agenda harus berada dalam tahun ajaran periode. Pengubahan/pembatalan hanya untuk pertemuan TERJADWAL dengan presensi BELUM_DIBUKA dan tanpa catatan presensi. Pembatalan memerlukan alasan dan mempertahankan riwayat. Perubahan dan pembukaan presensi memakai kunci baris pertemuan yang sama agar tidak saling menimpa. Data dan audit tersimpan dalam transaksi yang sama.

### Delegasi tugas ekskul kepada anggota

Pembina Ekstrakurikuler tetap guru. Penanggung Jawab Pertemuan dan Pengurus Pendaftaran adalah tugas anggota siswa, bukan peran utama baru. Guru boleh membina beberapa ekskul, tetapi pasangan guru–periode tidak boleh memiliki penugasan bertumpuk.

Satu pertemuan memiliki maksimal satu penanggung jawab siswa aktif. Penugasan diberikan/diganti/dicabut guru Pembina melalui mobile; guru tetap dapat mengelola. Siswa hanya membuka/menutup presensi dan mencatat manual pada pertemuan tugasnya, termasuk dirinya sendiri. Perubahan saat sesi terbuka memerlukan alasan; koreksi setelah ditutup hanya guru. Anggota tidak mengubah jadwal, membatalkan agenda, atau mengelola prestasi melalui delegasi ini.

Pengurus pendaftaran berlaku untuk keanggotaan pada periode ekskul tertentu, boleh beberapa siswa. Pengurus membaca pendaftar dan memberi rekomendasi TERIMA/TOLAK dengan catatan; keputusan akhir dan pembentukan keanggotaan tetap guru. Rekomendasi hanya selama MENUNGGU, bukan untuk pendaftaran sendiri, dan perubahannya berupa riwayat baru.

Akses diperiksa setiap permintaan: akun/siswa aktif, penugasan berlaku, ekskul/periode aktif untuk delegasi siswa serta pembukaan/pencatatan awal oleh guru, anggota aktif saat ini dan (untuk pertemuan) masa keanggotaan mencakup tanggal pertemuan. Guru dengan penugasan yang masih berlaku tetap boleh membaca riwayat, mengoreksi catatan yang sudah ada dengan alasan/audit, dan menutup sesi yang sudah terbuka pada konteks nonaktif. Tidak boleh membuka sesi atau menambah catatan baru; batch campuran ditolak atomik. Perubahan status konteks dan mutasi presensi diserialisasi melalui kunci periode/ekskul. Pengakhiran keanggotaan mengakhiri tugas dalam transaksi yang sama; bergabung kembali tidak mengaktifkan tugas lama. Pencabutan tugas, keputusan pendaftaran dan presensi diserialisasi pada konteks terkait.

Presensi dan sesi menyimpan tepat satu jenis pelaku untuk setiap tindakan: guru atau siswa. Tidak mengganti FK guru dengan ID siswa. Riwayat lama tetap utuh. Web Admin hanya membaca penanggung jawab; penunjukan anggota dilakukan guru Pembina.

## Integrasi pendampingan dan notifikasi

- Router BK/Wali tetap menggunakan satu controller pendampingan bersama. Penanganan dapat dibuka BK tanpa laporan, dan laporan terverifikasi siswa yang sama dapat dihubungkan secara eksplisit; laporan tidak dipindah diam-diam dari penanganan lain.
- Rencana konseling memiliki pilihan dibagikan_ke_orang_tua, bawaan tidak dibagikan. Membagikan jadwal hanya membuka tanggal/waktu; tujuan, asesmen, alasan pembukaan, dan rencana internal tidak ikut dibagikan kepada orang tua atau siswa. Ringkasan yang diizinkan tetap terpisah.
- Notifikasi tahap ini memakai kotak masuk, pop-up penting dan notifikasi lokal Android dari polling API setiap 30 detik untuk Siswa/Orang Tua. Belum ada push yang menerima pesan baru ketika proses aplikasi berhenti; notifikasi sistem iOS belum tersedia. Orang tua menerima presensi sekolah, pelanggaran terverifikasi, jadwal yang dibagikan dan tindak lanjut yang diizinkan. Siswa menerima keputusan pendaftaran ekskul, penugasan ekskul, dan perubahan status badge.
- Notifikasi dibentuk bersama audit dalam transaksi bisnis yang sama, bukan saat halaman dibuka. Kunci kejadian mencegah penerima ganda. Kejadian gagal/rollback tidak mengirim notifikasi.
- Notifikasi orang tua menyimpan siswa terkait. Penerima dan hubungan keluarga aktif diperiksa kembali saat membaca; notifikasi lama tanpa konteks anak tetap umum, tidak ditebak milik anak yang dipilih.
- Navigasi bawah Siswa: Beranda, Riwayat, Ekskul, Badge, Profil. Badge juga dari Beranda dan notifikasi dari lonceng. Guru/BK/Wali/Pembina memakai workspace Guru bersama; guru yang juga diberi peran Kesiswaan memperoleh tab Kesiswaan tambahan tanpa kehilangan Presensi Guru.
- Admin dapat menautkan atau membuat anak dari Orang Tua, serta orang tua dari Siswa. Hubungan dan akun baru atomik, memakai validasi yang sama dari kedua arah.

## Zuhur mandiri dan transisi data

- Admin mengelola agama dan jenis_kelamin (L/P). Data lama yang belum lengkap ditandai, tidak ditebak atau diasumsikan Islam. Perubahan data tidak mengubah snapshot sesi sebelumnya.
- Siswi Muslim dapat menyatakan Berhalangan sejak sesi Zuhur hari ini dibuat sampai sesi ditutup atau jendela QR berakhir, termasuk sebelum QR aktif, dengan konfirmasi tanpa verifikasi guru. Server memeriksa akun sendiri, agama, jenis kelamin, kepesertaan dan catatan sebelumnya. Satu catatan per siswa/sesi; tidak mengganti catatan yang sudah ada.
- Pernyataan disimpan sebagai PENGECUALIAN_SAH, metode PERNYATAAN_SISWI; tanpa rincian kesehatan, diaudit, tidak dihitung Alfa dan dilewati dalam syarat kehadiran badge. Guru tetap dapat mengoreksi kedua jenis kelamin dengan alasan.
- Finalisasi berjalan setiap 10 detik serta sebelum akses API presensi terkait. TIDAK_SALAT hanya mengisi peserta snapshot yang belum tercatat. Penyimpanan dikunci per sesi; tidak menimpa Hadir, Berhalangan atau koreksi guru.
- Ketika QR diperpanjang, catatan otomatis TIDAK_SALAT boleh diganti oleh scan yang sah. Catatan yang sudah dikoreksi guru tidak dapat diganti siswa.
- Sesi sebelum migrasi tetap legacy: tidak ada backfill ketidakhadiran otomatis. Implementasi ini tidak menyimpulkan keadaan ibadah sebenarnya dari data kosong; label Tidak Salat merupakan status administratif yang bisa dikoreksi guru.
- Riwayat menampilkan Masuk dan Salat Zuhur terpisah, tanpa pulang, penilaian cepat/lambat atau tepat waktu pada pencatatan baru. Siswa non-Muslim tidak diwajibkan pada sesi Zuhur baru. Orang tua dapat memilih setiap anak yang hubungan keluarganya masih berlaku.

## Profil sendiri, impor data master dan monitor presensi

- Semua akun web/mobile mengubah kontak dan foto sendiri melalui API profil bersama. Identitas resmi, agama, jenis kelamin, kelas, status dan peran hanya Admin. Siswa baru wajib memiliki agama dan jenis kelamin; data lama yang kosong tidak ditebak.
- Ganti sandi memerlukan sandi lama, sandi baru dan konfirmasi; seluruh sesi lama dicabut dalam transaksi yang sama. Perangkat saat ini menerima token pengganti. Foto JPEG/PNG maksimal 2 MB diproses dan disajikan lewat API berizin.
- Impor Excel untuk Siswa, Guru, dan Orang Tua memakai pratinjau yang bisa diedit. NISN menjadi identitas pencocokan siswa; username menjadi identitas akun Guru dan Orang Tua, sedangkan ID pegawai Guru membantu mendeteksi bentrokan identitas. Satu baris Orang Tua menghubungkan satu anak berdasarkan NISN; username yang sama boleh muncul untuk beberapa anak dengan profil konsisten. File sama dilewati; perubahan akun lama pada mode ADD memerlukan keputusan Lewati atau Timpa. Baris tidak valid wajib diperbaiki. Impor tidak mengganti username/sandi akun lama, tidak mengosongkan kolom opsional yang kosong, dan tidak memindahkan kelas. Batch atomik, berlaku 30 menit dan idempoten ketika commit diulang.
- Username unik lintas Guru, Siswa, dan Orang Tua. NISN, NIS bila terisi, dan identitas pegawai Guru bila terisi unik sesuai jenisnya. Jenis kelamin dan agama siswa tetap hanya dapat diubah Admin. Guru yang sudah ada dapat memperoleh peran tambahan Admin, Kesiswaan, Kepala Sekolah, atau Guru BK; hak lama dan sesi diperiksa ulang setelah perubahan peran.
- Kesiswaan mobile menggunakan endpoint khusus untuk membuat dan memeriksa laporan pelanggaran, memutuskan usulan tindak lanjut yang memang boleh dibaca Kesiswaan, meninjau pengajuan prestasi siswa berikut foto buktinya, melihat prestasi resmi, dan melihat ekskul yang dibina akun tersebut. Akun Kesiswaan saja tidak memperoleh presensi. Bukti laporan web dapat dipratinjau untuk PDF/JPEG/PNG sesuai akses yang sudah ada. Ekspor laporan web menggunakan PDF dan mengikuti filter yang aktif; Kepala Sekolah dapat mengunduh PDF per ekskul.
- Guru membaca aktivitas pencatatan/koreksi terpisah dari input manual. Pembaruan snapshot Zuhur hanya menambahkan peserta yang memenuhi syarat sebelum QR berakhir; tidak menghapus presensi. Pembukaan sesi baru tanpa peserta ditolak.
- Rincian kontrak dan batas validasi: [Profil dan impor](api/PROFILE_AND_IMPORT.md).

## Pengajuan prestasi siswa dan pembatas keamanan

- Siswa aktif dapat mengajukan prestasi **individu non-ekskul milik sendiri**. Tim dan prestasi ekskul tetap dicatat staf melalui alur yang sudah ada. Data pengajuan terpisah dari portofolio resmi.
- Status pengajuan: DRAF, MENUNGGU, DITERIMA, DITOLAK. Wajib satu bukti JPEG/PNG maksimal 5 MB sebelum dikirim. Gambar diperiksa/diproses ulang dan disajikan privat hanya kepada pemohon serta Kesiswaan; Kesiswaan tidak membaca draf yang belum dikirim.
- Siswa dapat melanjutkan/mengubah draf dan mengganti bukti. Setelah dikirim tidak dapat diedit; penolakan wajib beralasan dan siswa dapat membuat pengajuan baru. Identitas permintaan mencegah draf ganda akibat pengulangan permintaan.
- Kesiswaan menerima/menolak satu per satu. Persetujuan membentuk tepat satu portofolio AKTIF dengan pemohon sebagai peserta dan Kesiswaan pelaku keputusan sebagai pencatat, beserta lampiran, audit dan notifikasi dalam transaksi sama. Pengulangan keputusan sama mengembalikan hasil tersimpan; keputusan berlawanan ditolak. Ini persetujuan prestasi, bukan pemberian/verifikasi badge manual.
- Pengajuan draf/menunggu/ditolak tidak menjadi statistik prestasi, tidak berlabel terverifikasi, dan bukan sumber badge. Penghitungan badge baru dilakukan setelah persetujuan tersimpan; kegagalan perhitungan dinyatakan tertunda dan tidak membuat portofolio ulang.
- Endpoint pengajuan lama dihentikan dengan CLIENT_UPDATE_REQUIRED. Prestasi lama tidak dibatalkan otomatis karena sumber pencatatannya tidak dapat ditentukan secara andal; peninjauan berwenang memakai pembatalan/koreksi yang ada.
- Mobile mengikat request, retry dan penerapan hasil pada generasi sesi. Pergantian akun/logout/pengakhiran sesi membatalkan pemakaian hasil lama; retry setelah refresh hanya boleh dalam generasi yang sama. Operasi server yang sudah diterima sebelum logout tidak diasumsikan dapat dibatalkan.
- Parser impor memakai byte dekompresi aktual, maksimum input 5 MB, agregat 25 MB, per-entry 10 MB dan 256 entry. Parser berjalan terpisah, maksimum satu pekerjaan per proses API tanpa antrean, deadline 15 detik dan V8 old-space 128 MiB (bukan batas seluruh RSS proses). Kegagalan/pembatalan tidak membuat batch impor.
- Kontrak: [Pengajuan prestasi](api/ACHIEVEMENT_SUBMISSIONS.md).
