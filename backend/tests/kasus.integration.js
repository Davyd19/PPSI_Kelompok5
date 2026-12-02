const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { models, sequelize } = require('../src/models');

let server, base, teacherToken, studentToken;

before(async () => {
  server = require('../src/app').listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}/api/v1`;

  // Login guru
  const resTeacher = await fetch(base + '/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identitas_akun: 'contoh.guru', kata_sandi: 'Contoh123!', platform: 'mobile' })
  });
  const dataTeacher = await resTeacher.json();
  teacherToken = dataTeacher.data.access_token;

  // Login siswa
  const resStudent = await fetch(base + '/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identitas_akun: 'contoh.siswa', kata_sandi: 'Contoh123!', platform: 'mobile' })
  });
  const dataStudent = await resStudent.json();
  studentToken = dataStudent.data.access_token;
});

after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  await sequelize.close();
});

async function api(path, { method = 'GET', body, token = teacherToken } = {}) {
  const headers = {
    ...(token ? { Authorization: 'Bearer ' + token } : {}),
    ...(body ? { 'Content-Type': 'application/json' } : {})
  };
  const res = await fetch(base + path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });
  const json = await res.json().catch(() => null);
  return { status: res.status, data: json?.data, error: json?.error, body: json };
}

test('Guru BK: alur lengkap kasus dan aksi verifikasi, konseling, tindak lanjut, eskalasi, dan penutupan', async () => {
  // Buat 1 laporan baru khusus pengujian otomatis
  const newReport = await models.laporan.create({
    id_siswa: 1,
    id_versi_aturan_penanganan: 1,
    id_guru_pelapor: 2,
    waktu_kejadian: new Date(),
    uraian: 'Laporan uji otomatis siklus kasus',
    status_verifikasi: 'MENUNGGU',
    status_tindak_lanjut: 'BELUM_DITINDAKLANJUTI'
  });

  // 1. Ambil daftar kasus
  const list = await api('/guru-bk/kasus');
  assert.equal(list.status, 200);
  assert.ok(Array.isArray(list.data));
  assert.ok(list.data.length >= 1);

  // Filter status
  const waitingList = await api('/guru-bk/kasus?status=MENUNGGU_VERIFIKASI');
  assert.equal(waitingList.status, 200);
  assert.ok(waitingList.data.every(k => k.status === 'MENUNGGU_VERIFIKASI'));
  const waitingCase = waitingList.data.find(k => k.id === newReport.id);
  assert.ok(waitingCase, 'Harus ada kasus uji berstatus MENUNGGU_VERIFIKASI');

  // 2. Ambil detail kasus
  const detail = await api(`/guru-bk/kasus/${waitingCase.id}`);
  assert.equal(detail.status, 200);
  assert.equal(detail.data.id, waitingCase.id);
  assert.ok(Array.isArray(detail.data.riwayat));
  assert.ok(detail.data.riwayat.length >= 1);

  // 3. Verifikasi & Terima Laporan
  const verifyRes = await api(`/guru-bk/kasus/${waitingCase.id}/verifikasi`, {
    method: 'POST',
    body: { hasil: 'TERIMA', catatan: 'Laporan diverifikasi lengkap dan valid.' }
  });
  assert.equal(verifyRes.status, 200);

  // Verifikasi status berubah jadi DALAM_PEMBINAAN
  const updatedDetail = await api(`/guru-bk/kasus/${waitingCase.id}`);
  assert.equal(updatedDetail.data.status, 'DALAM_PEMBINAAN');

  // 4. Rencana Konseling
  const planSave = await api(`/guru-bk/kasus/${waitingCase.id}/rencana-konseling`, {
    method: 'POST',
    body: {
      tujuan: 'Mengubah pola keterlambatan siswa',
      bentuk_kegiatan: 'KONSELING_INDIVIDU',
      jadwal: '2026-12-01T09:00:00.000Z',
      rencana_tindak_lanjut: 'Check-in setiap pagi dengan guru piket'
    }
  });
  assert.equal(planSave.status, 201);

  const planGet = await api(`/guru-bk/kasus/${waitingCase.id}/rencana-konseling`);
  assert.equal(planGet.status, 200);
  assert.equal(planGet.data.tujuan, 'Mengubah pola keterlambatan siswa');

  // Status kasus kini RENCANA_KONSELING_AKTIF
  const planCaseDetail = await api(`/guru-bk/kasus/${waitingCase.id}`);
  assert.equal(planCaseDetail.data.status, 'RENCANA_KONSELING_AKTIF');

  // 5. Catatan Konseling & Asesmen
  const noteRes = await api(`/guru-bk/kasus/${waitingCase.id}/catatan-konseling`, {
    method: 'POST',
    body: {
      kondisi_permasalahan: 'Siswa sering begadang bermain game',
      hasil_asesmen: 'Kurang manajemen waktu dan minim kontrol diri malam hari',
      ringkasan_konseling: 'Siswa menyadari dampak begadang dan menyepakati jadwal tidur teratur',
      rencana_tindak_lanjut: 'Evaluasi jadwal harian dalam 1 pekan'
    }
  });
  assert.equal(noteRes.status, 201);

  // 6. Tindak Lanjut & Keterlibatan Orang Tua
  const parentRes = await api(`/guru-bk/kasus/${waitingCase.id}/tindak-lanjut-ortu`, {
    method: 'POST',
    body: {
      hasil_komunikasi: 'Orang tua setuju mendampingi siswa dan membatasi gawai pukul 21:00',
      tanggal_komunikasi: '2026-11-25T10:00:00.000Z',
      bentuk_keterlibatan: 'Panggilan Sekolah',
      rencana_tindak_lanjut: 'Komunikasi berkala via WhatsApp setiap Jumat'
    }
  });
  assert.equal(parentRes.status, 201);

  // 7. Pemantauan Perkembangan
  const monitorRes1 = await api(`/guru-bk/kasus/${waitingCase.id}/pemantauan`, {
    method: 'POST',
    body: { keputusan: 'TIDAK_PERLU' }
  });
  assert.equal(monitorRes1.status, 200);

  const monitorRes2 = await api(`/guru-bk/kasus/${waitingCase.id}/tindak-lanjut`, {
    method: 'POST',
    body: { catatan: 'Tambahan konseling kelompok bersama teman sebaya' }
  });
  assert.equal(monitorRes2.status, 200);

  // 8. Usulan Eskalasi / Rujukan
  const eskalasiRes = await api(`/guru-bk/kasus/${waitingCase.id}/eskalasi`, {
    method: 'POST',
    body: {
      pihak_tujuan: 'Psikolog Rekanan Sekolah',
      alasan: 'Dibutuhkan intervensi psikologis lebih mendalam',
      hasil_evaluasi: 'Perkembangan melambat setelah 3 sesi',
      informasi_pendukung: 'Hasil tes psikologi awal terlampir'
    }
  });
  assert.equal(eskalasiRes.status, 200);

  const eskalasiCaseDetail = await api(`/guru-bk/kasus/${waitingCase.id}`);
  assert.equal(eskalasiCaseDetail.data.status, 'DIRUJUK_ESKALASI');

  // 9. Tutup Kasus
  const closeRes = await api(`/guru-bk/kasus/${waitingCase.id}/tutup`, {
    method: 'POST',
    body: {
      alasan_penutupan: 'Target pembinaan dan rujukan tercapai',
      catatan_pendukung: 'Presensi 100% tepat waktu selama 2 pekan berturut-turut',
      catatan_akhir: 'Kasus resmi ditutup dengan rekomendasi apresiasi siswa'
    }
  });
  assert.equal(closeRes.status, 200);

  const closedCaseDetail = await api(`/guru-bk/kasus/${waitingCase.id}`);
  assert.equal(closedCaseDetail.data.status, 'SELESAI_DITUTUP');
  assert.ok(closedCaseDetail.data.riwayat.length >= 8);
});

test('Wali Kelas: alur melihat kasus siswa perwalian, pembinaan, ortu, pemantauan, dan usulan', async () => {
  // 1. Ambil daftar kasus kelas perwalian
  const list = await api('/wali-kelas/kasus');
  assert.equal(list.status, 200);
  assert.ok(Array.isArray(list.data));
  assert.ok(list.data.length >= 1);

  const caseItem = list.data[0];

  // 2. Detail kasus
  const detail = await api(`/wali-kelas/kasus/${caseItem.id}`);
  assert.equal(detail.status, 200);
  assert.equal(detail.data.id, caseItem.id);

  // 3. Catatan Pembinaan Wali Kelas
  const pembinaanRes = await api(`/wali-kelas/kasus/${caseItem.id}/catatan-pembinaan`, {
    method: 'POST',
    body: {
      hasil_pembinaan: 'Siswa ditegur dan diarahkan untuk menjaga ketertiban kelas',
      tindakan_diberikan: 'Pemberian tugas refleksi diri tertulis',
      rencana_tindak_lanjut: 'Pengecekan tugas refleksi esok hari'
    }
  });
  assert.equal(pembinaanRes.status, 201);

  // 4. Keterlibatan Orang Tua Siswa Perwalian
  const ortuRes = await api(`/wali-kelas/kasus/${caseItem.id}/tindak-lanjut-ortu`, {
    method: 'POST',
    body: {
      hasil_komunikasi: 'Wali murid diberitahukan perihal catatan pembinaan di kelas',
      tanggal_komunikasi: '2026-11-25T11:00:00.000Z',
      bentuk_keterlibatan: 'Telepon',
      rencana_tindak_lanjut: 'Orang tua memantau keberangkatan siswa dari rumah'
    }
  });
  assert.equal(ortuRes.status, 201);

  // 5. Pemantauan Wali Kelas
  const pemantauanRes = await api(`/wali-kelas/kasus/${caseItem.id}/pemantauan`, {
    method: 'POST',
    body: { keputusan: 'TIDAK_PERLU' }
  });
  assert.equal(pemantauanRes.status, 200);

  // 6. Usulan Wali Kelas (Penutupan / Eskalasi) - status kasus penanganan tetap aktif
  const statusBefore = caseItem.status;
  const usulanRes = await api(`/wali-kelas/kasus/${caseItem.id}/usulan`, {
    method: 'POST',
    body: {
      jenis_usulan: 'PENUTUPAN',
      alasan: 'Siswa menunjukkan perubahan positif signifikan di kelas',
      catatan_pendukung: 'Laporan harian guru mapel menunjukkan ketertiban penuh'
    }
  });
  assert.equal(usulanRes.status, 200);

  // Riwayat bertambah dengan jenis USULAN_PENUTUPAN
  const detailAfter = await api(`/wali-kelas/kasus/${caseItem.id}`);
  const hasUsulan = detailAfter.data.riwayat.some(r => r.deskripsi.includes('Usulan Penutupan Kasus'));
  assert.ok(hasUsulan, 'Harus ada riwayat usulan penutupan kasus');
});

test('Akses terlarang ditolak jika role tidak sesuai', async () => {
  // Siswa mencoba mengakses endpoint Guru BK
  const resBk = await api('/guru-bk/kasus', { token: studentToken });
  assert.equal(resBk.status, 403);

  // Siswa mencoba mengakses endpoint Wali Kelas
  const resWali = await api('/wali-kelas/kasus', { token: studentToken });
  assert.equal(resWali.status, 403);
});
