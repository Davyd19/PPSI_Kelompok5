const { test, before, after, mock } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const { randomUUID } = require('node:crypto');
const assertQa = () => assert.match(process.env.DB_NAME || '', /^sim_admin_security_.*_qa$/);
assertQa();
const marker = randomUUID().slice(0, 8), storage = path.resolve(__dirname, '../storage/qa-security-' + marker);
process.env.PRESTASI_UPLOAD_DIR = storage;
const { models, sequelize } = require('../src/models');
const { hashPassword } = require('../src/utils/security');
const { today } = require('../src/controllers/auth.controller');
let server, base, student, other, staff, admin, teacher, pupil, peer, reviewer, coach, image, year;
async function api(route, token, body, method) {
  const binary = Buffer.isBuffer(body);
  const response = await fetch(base + route, { method: method || (body ? 'POST' : 'GET'), headers: {
    ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(body ? { 'Content-Type': binary ? 'application/octet-stream' : 'application/json' } : {}),
  }, ...(body ? { body: binary ? body : JSON.stringify(body) } : {}) });
  return { status: response.status, ...await response.json() };
}
async function login(name, platform = 'mobile') {
  const r = await api('/auth/login', null, { identitas_akun: name, kata_sandi: 'Contoh123!', platform });
  assert.equal(r.status, 200, JSON.stringify(r)); return r.data.access_token;
}
function values(suffix = randomUUID().slice(0, 6)) {
  return { client_request_id: randomUUID(), judul: 'Security QA ' + marker + ' ' + suffix, tanggal: today(), tingkat_prestasi: 'SEKOLAH', hasil_prestasi: 'Juara 2', deskripsi: 'Data dummy untuk pengujian.' };
}
async function pending() {
  const input = values(), created = await api('/student/achievement-submissions', student, input);
  assert.equal(created.status, 201, JSON.stringify(created));
  const id = created.data.id;
  assert.equal((await api(`/student/achievement-submissions/${id}/attachment`, student, image)).status, 200);
  assert.equal((await api(`/student/achievement-submissions/${id}/submit`, student, {})).status, 200);
  return { id, input };
}
before(async () => {
  await fs.mkdir(storage, { recursive: true });
  server = require('../src/app').listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}/api/v1`;
  const hash = await hashPassword('Contoh123!');
  pupil = await models.siswa.create({ nama: 'Security Dummy A', nisn: '88' + String(Date.now() % 100000000).padStart(8, '0'), identitas_login: 'security.' + marker + '.a', hash_kata_sandi: hash, status_akun: 'AKTIF', status_siswa: 'AKTIF', agama: 'ISLAM', jenis_kelamin: 'L' });
  peer = await models.siswa.create({ nama: 'Security Dummy B', nisn: '89' + String(Date.now() % 100000000).padStart(8, '0'), identitas_login: 'security.' + marker + '.b', hash_kata_sandi: hash, status_akun: 'AKTIF', status_siswa: 'AKTIF', agama: 'ISLAM', jenis_kelamin: 'P' });
  student = await login(pupil.identitas_login); other = await login(peer.identitas_login);
  staff = await login('contoh.kesiswaan', 'web'); admin = await login('contoh.admin', 'web'); teacher = await login('contoh.pembina');
  reviewer = await models.guru.findOne({ where: { identitas_login: 'contoh.kesiswaan' } });
  coach = await models.guru.findOne({ where: { identitas_login: 'contoh.pembina' } });
  year = await models.tahun.findOne({ where: { aktif: true } });
  image = await require('sharp')({ create: { width: 32, height: 24, channels: 3, background: '#123456' } }).png().toBuffer();
});
after(async () => {
  mock.restoreAll();
  if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
  await sequelize.close();
  const allowed = path.resolve(__dirname, '../storage') + path.sep;
  assert.ok(storage.startsWith(allowed) && path.basename(storage).startsWith('qa-security-'));
  await fs.rm(storage, { recursive: true, force: true }); // only generated dummy evidence for this run
});
test('legacy student endpoint is closed and cannot create official portfolios', async () => {
  const input = values();
  const r = await api('/student/achievements/submit', student, input);
  assert.equal(r.status, 410); assert.equal(r.error.code, 'CLIENT_UPDATE_REQUIRED');
  assert.equal(await models.portofolio.count({ where: { judul: input.judul } }), 0);
});
test('draft input, roles, ownership, required evidence and retries are enforced', async () => {
  const input = values();
  assert.equal((await api('/student/achievement-submissions', teacher, input)).status, 403);
  assert.equal((await api('/student/achievement-submissions', student, { ...input, id_siswa: peer.id })).status, 422);
  assert.equal((await api('/student/achievement-submissions', student, { ...input, tingkat_prestasi: 'Akademik' })).status, 422);
  const r = await api('/student/achievement-submissions', student, input); assert.equal(r.status, 201, JSON.stringify(r));
  const id = r.data.id;
  assert.equal((await api('/student/achievement-submissions', student, input)).data.id, id);
  assert.equal((await api(`/student/achievement-submissions/${id}`, other)).status, 404);
  assert.equal((await api(`/student/achievement-submissions/${id}/attachment`, other, image)).status, 404);
  assert.equal((await api(`/kesiswaan/achievement-submissions/${id}`, staff)).status, 404);
  assert.equal((await api(`/student/achievement-submissions/${id}/submit`, student, {})).status, 422);
  assert.equal((await api(`/student/achievement-submissions/${id}/attachment`, student, Buffer.from('%PDF-dummy%%EOF'))).status, 422);
  assert.equal((await api(`/student/achievement-submissions/${id}/attachment`, student, Buffer.alloc(5 * 1024 * 1024 + 1))).status, 413);
  const uploaded = await api(`/student/achievement-submissions/${id}/attachment`, student, image);
  assert.equal(uploaded.status, 200); assert.equal(uploaded.data.has_attachment, true); assert.equal(uploaded.data.lokasi_berkas, undefined);
  const file = await fetch(base + `/student/achievement-submissions/${id}/attachment`, { headers: { Authorization: 'Bearer ' + student } });
  assert.equal(file.status, 200); assert.ok(file.headers.get('content-disposition').startsWith('attachment'));
  assert.match(file.headers.get('cache-control'), /no-store/); assert.ok((await file.arrayBuffer()).byteLength > 100);
  assert.equal((await api(`/student/achievement-submissions/${id}/submit`, student, {})).data.status, 'MENUNGGU');
  assert.equal((await api(`/student/achievement-submissions/${id}/submit`, student, {})).data.status, 'MENUNGGU');
  assert.equal((await api(`/student/achievement-submissions/${id}`, student, { judul: 'Menimpa' }, 'PATCH')).status, 409);
  assert.equal((await api(`/student/achievement-submissions/${id}/attachment`, student, image)).status, 409);
  assert.equal(await models.portofolio.count({ where: { judul: input.judul } }), 0);
  assert.equal(await models.pencapaian.count({ where: { id_siswa: pupil.id } }), 0);
  assert.equal((await api('/student/achievements', student)).data.summary.total_achievements, 0);
  assert.equal((await api('/kesiswaan/achievement-submissions?q=' + marker, staff)).data.some(row => row.id === id), true);
});
test('concurrent approval creates one official portfolio with the real reviewer and one notification', async () => {
  const { id, input } = await pending(), route = `/kesiswaan/achievement-submissions/${id}/decision`;
  assert.equal((await api(route, admin, { keputusan: 'TERIMA' })).status, 403);
  const results = await Promise.all([api(route, staff, { keputusan: 'TERIMA' }), api(route, staff, { keputusan: 'TERIMA' })]);
  assert.ok(results.every(r => r.status === 200), JSON.stringify(results));
  assert.equal(results[0].data.id_portofolio, results[1].data.id_portofolio);
  const portfolios = await models.portofolio.findAll({ where: { judul: input.judul } }); assert.equal(portfolios.length, 1);
  assert.equal(portfolios[0].id_guru_pencatat, reviewer.id); assert.equal(portfolios[0].status_catatan, 'AKTIF');
  assert.equal(await models.peserta.count({ where: { id_portofolio: portfolios[0].id, id_siswa: pupil.id } }), 1);
  assert.equal(await models.lampiran.count({ where: { id_portofolio: portfolios[0].id } }), 1);
  assert.equal(await models.audit.count({ where: { nama_tabel: 'pengajuan_prestasi', identitas_data: String(id), jenis_tindakan: 'PUTUSKAN_PENGAJUAN_PRESTASI' } }), 1);
  assert.equal(await models.notifikasi.count({ where: { tujuan: 'PENGAJUAN_PRESTASI', identitas_tujuan: id } }), 1);
  assert.equal((await api(route, staff, { keputusan: 'TOLAK', catatan: 'Berbeda' })).status, 409);
  assert.equal((await api('/student/achievements', student)).data.summary.total_achievements, 1);
});
test('rejection requires a reason and leaves no official portfolio', async () => {
  const { id, input } = await pending(), route = `/kesiswaan/achievement-submissions/${id}/decision`;
  assert.equal((await api(route, staff, { keputusan: 'TOLAK' })).status, 422);
  const rejected = await api(route, staff, { keputusan: 'TOLAK', catatan: 'Bukti perlu diperbaiki.' });
  assert.equal(rejected.status, 200); assert.equal(rejected.data.status, 'DITOLAK'); assert.equal(rejected.data.id_portofolio, null);
  assert.equal(await models.portofolio.count({ where: { judul: input.judul } }), 0);
  assert.equal((await api(route, staff, { keputusan: 'TERIMA' })).status, 409);
});
test('notification failure rolls back decision, portfolio, participant and attachment atomically', async () => {
  const { id, input } = await pending();
  const original = models.notifikasi.findOrCreate;
  mock.method(models.notifikasi, 'findOrCreate', async function (options) {
    if (options.defaults?.tujuan === 'PENGAJUAN_PRESTASI') throw Error('Dummy notification failure');
    return original.call(this, options);
  });
  try { assert.equal((await api(`/kesiswaan/achievement-submissions/${id}/decision`, staff, { keputusan: 'TERIMA' })).status, 500); }
  finally { mock.restoreAll(); }
  assert.equal((await models.pengajuan_prestasi.findByPk(id)).status, 'MENUNGGU');
  assert.equal(await models.portofolio.count({ where: { judul: input.judul } }), 0);
  assert.equal(await models.notifikasi.count({ where: { tujuan: 'PENGAJUAN_PRESTASI', identitas_tujuan: id } }), 0);
});
async function clubFixture() {
  const club = await models.ekskul.create({ nama: 'Security QA ' + randomUUID(), status: 'AKTIF' });
  const period = await models.periode_ekskul.create({ id_ekstrakurikuler: club.id, id_tahun_ajaran: year.id, status_kegiatan: 'AKTIF', status_pendaftaran: 'DIBUKA' });
  await models.pembina.create({ id_guru: coach.id, id_periode_ekstrakurikuler: period.id, tanggal_mulai: year.tanggal_mulai });
  const members = [];
  for (const p of [pupil, peer]) { const member = await models.anggota.create({ id_siswa: p.id, id_periode_ekstrakurikuler: period.id }); members.push(member); await models.masa.create({ id_keanggotaan_ekstrakurikuler: member.id, tanggal_mulai: year.tanggal_mulai }); }
  const meeting = await models.pertemuan.create({ id_periode_ekstrakurikuler: period.id, tanggal: today(), jam_mulai: '08:00:00', jam_selesai: '10:00:00', lokasi: 'Lokasi QA', status_pertemuan: 'TERJADWAL', status_presensi: 'BELUM_DIBUKA' });
  return { club, period, members, meeting };
}
const attendance = (member, status = 'HADIR', note) => ({ id_keanggotaan: member.id, status_kehadiran: status, ...(note ? { keterangan: note } : {}) });
for (const inactive of ['period', 'club']) test(`inactive ${inactive} permits only existing corrections and closing, with batch rollback`, async () => {
  const { club, period, members, meeting } = await clubFixture(), root = `/pembina/pertemuan/${meeting.id}`;
  assert.equal((await api(root + '/buka', teacher, {})).status, 200);
  assert.equal((await api(root + '/presensi', teacher, { presensi: [attendance(members[0])] }, 'PUT')).status, 200);
  await (inactive === 'period' ? period.update({ status_kegiatan: 'NONAKTIF' }) : club.update({ status: 'NONAKTIF' }));
  assert.equal((await api(root + '/presensi', teacher, { presensi: [attendance(members[0], 'IZIN')] }, 'PUT')).status, 422);
  const mixed = await api(root + '/presensi', teacher, { presensi: [attendance(members[0], 'SAKIT', 'Koreksi dummy'), attendance(members[1])] }, 'PUT');
  assert.equal(mixed.status, 403, JSON.stringify(mixed));
  assert.equal((await models.presensi_ekskul.findOne({ where: { id_pertemuan_ekstrakurikuler: meeting.id } })).status_kehadiran, 'HADIR');
  assert.equal((await api(root + '/presensi', teacher, { presensi: [attendance(members[0], 'IZIN', 'Koreksi beralasan')] }, 'PUT')).status, 200);
  assert.equal((await api(root + '/tutup', teacher, {})).status, 200);
  assert.equal((await api(root + '/presensi', teacher, { presensi: [attendance(members[0], 'SAKIT', 'Koreksi setelah ditutup')] }, 'PUT')).status, 200);
  const untouched = await models.pertemuan.create({ id_periode_ekstrakurikuler: period.id, tanggal: today(), jam_mulai: '11:00:00', jam_selesai: '12:00:00', lokasi: 'QA', status_pertemuan: 'TERJADWAL', status_presensi: 'BELUM_DIBUKA' });
  assert.equal((await api(`/pembina/pertemuan/${untouched.id}/buka`, teacher, {})).status, 403);
  assert.equal(await models.presensi_ekskul.count({ where: { id_pertemuan_ekstrakurikuler: meeting.id } }), 1);
});
test('deactivation and attendance serialize; subsequent initial attendance is rejected', async () => {
  const { club, members, meeting } = await clubFixture(), root = `/pembina/pertemuan/${meeting.id}`;
  assert.equal((await api(root + '/buka', teacher, {})).status, 200);
  const [mark, deactivate] = await Promise.all([
    api(root + '/presensi', teacher, { presensi: [attendance(members[0])] }, 'PUT'),
    api(`/admin/ekskul/${club.id}`, admin, { status: 'NONAKTIF' }, 'PATCH'),
  ]);
  assert.equal(deactivate.status, 200); assert.ok([200, 403].includes(mark.status), JSON.stringify(mark));
  assert.equal(await models.presensi_ekskul.count({ where: { id_pertemuan_ekstrakurikuler: meeting.id } }), mark.status === 200 ? 1 : 0);
  assert.equal((await api(root + '/presensi', teacher, { presensi: [attendance(members[1])] }, 'PUT')).status, 403);
});
