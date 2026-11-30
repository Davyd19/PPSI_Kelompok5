const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { models, sequelize } = require('../src/models');
const { today } = require('../src/controllers/auth.controller');
let server, base, admin, teacher, s1, s2, outsider, club, period, members, students;
const salt = require('crypto').randomBytes(4).toString('hex');
async function req(path, body, method = body ? 'POST' : 'GET', token = teacher) {
  const response = await fetch(base + path, { method, headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: response.status, ...await response.json() };
}
async function login(identity, platform = 'mobile') {
  const r = await req('/auth/login', { identitas_akun: identity, kata_sandi: 'Contoh123!', platform }, 'POST', null);
  assert.equal(r.status, 200, JSON.stringify(r)); return r.data.access_token;
}
async function meeting() {
  const r = await req(`/pembina/kegiatan/${period.id}/pertemuan`, { tanggal: today(), jam_mulai: '14:00', jam_selesai: '16:00', lokasi: 'Lapangan QA', agenda: 'Delegasi anggota' });
  assert.equal(r.status, 201, JSON.stringify(r)); return r.data;
}
const taskPath = id => `/pembina/pertemuan/${id}/penanggung-jawab`;
const studentPath = id => `/student/ekskul-tugas/pertemuan/${id}`;
const attendance = (member, status = 'HADIR', note) => ({ presensi: [{ id_keanggotaan: member.id, status_kehadiran: status, ...(note ? { keterangan: note } : {}) }] });
before(async () => {
  if (!/^sim_admin_.*_qa$/.test(process.env.DB_NAME || '')) throw Error('Database QA terpisah wajib.');
  server = require('../src/app').listen(0, '127.0.0.1'); await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}/api/v1`;
  admin = await login('contoh.admin', 'web'); teacher = await login('contoh.pembina'); outsider = await login('contoh.siswa');
  const y = await models.tahun.findOne({ where: { aktif: true } });
  const g = await models.guru.findOne({ where: { identitas_login: 'contoh.pembina' } });
  club = (await req('/admin/ekskul', { nama: 'Delegasi ' + salt, status: 'AKTIF' }, 'POST', admin)).data;
  period = (await req('/admin/periode_ekskul', { id_ekstrakurikuler: club.id, id_tahun_ajaran: y.id, kapasitas: null, pendaftaran_mulai: null, pendaftaran_selesai: null, status_pendaftaran: 'DIBUKA', status_kegiatan: 'AKTIF' }, 'POST', admin)).data;
  assert.equal((await req('/admin/pembina', { id_guru: g.id, id_periode_ekstrakurikuler: period.id, tanggal_mulai: y.tanggal_mulai, tanggal_selesai: null }, 'POST', admin)).status, 201);
  students = []; members = [];
  for (let i = 0; i < 3; i++) {
    const r = await req('/admin/siswa', { nama: 'Anggota Delegasi ' + i, nisn: String((Date.now() % 9000000000) + i).padStart(10, '0'), identitas_login: `delegasi.${salt}.${i}`, kata_sandi: 'Contoh123!', status_siswa: 'AKTIF', status_akun: 'AKTIF' }, 'POST', admin);
    assert.equal(r.status, 201, JSON.stringify(r)); students.push(r.data);
    if (i < 2) { const m = await models.anggota.create({ id_siswa: r.data.id, id_periode_ekstrakurikuler: period.id }); members.push(m); await models.masa.create({ id_keanggotaan_ekstrakurikuler: m.id, tanggal_mulai: y.tanggal_mulai }); }
  }
  s1 = await login(students[0].identitas_login); s2 = await login(students[1].identitas_login);
});
after(async () => { if (server) { server.closeAllConnections(); await new Promise(r => server.close(r)); } await sequelize.close(); });
test('ordinary students and other platforms cannot manage meeting tasks', async () => {
  const m = await meeting();
  for (const token of [s1, outsider, admin]) assert.equal((await req(taskPath(m.id), { id_keanggotaan: members[0].id }, 'POST', token)).status, 403);
  assert.equal((await req(studentPath(m.id), undefined, 'GET', s1)).status, 403);
  assert.equal((await req('/student/ekskul-tugas', undefined, 'GET', admin)).status, 403);
  assert.equal((await req('/student/ekskul-tugas', undefined, 'GET', null)).status, 401);
});
test('one active responsible member per meeting and replacement preserves history', async () => {
  const m = await meeting();
  const first = await req(taskPath(m.id), { id_keanggotaan: members[0].id }); assert.equal(first.status, 201, JSON.stringify(first));
  assert.equal((await req(taskPath(m.id), { id_keanggotaan: members[0].id })).status, 409);
  const tasks = await req('/student/ekskul-tugas', undefined, 'GET', s1); assert.ok(tasks.data.pertemuan.some(x => x.id === m.id));
  assert.equal((await req(studentPath(m.id), undefined, 'GET', s2)).status, 403);
  const replacement = await req(taskPath(m.id), { id_keanggotaan: members[1].id }); assert.equal(replacement.status, 201);
  assert.equal((await req(studentPath(m.id), undefined, 'GET', s1)).status, 403);
  assert.equal((await req(studentPath(m.id), undefined, 'GET', s2)).status, 200);
  const history = await req(taskPath(m.id)); assert.equal(history.data.length, 2); assert.equal(history.data.filter(x => !x.waktu_berakhir).length, 1);
  // A stale revoke dialog must not remove a replacement assignment.
  assert.equal((await req(taskPath(m.id) + '/cabut', { id_penugasan: first.data.id })).status, 409);
  assert.equal((await req(taskPath(m.id) + '/cabut', { id_penugasan: replacement.data.id })).status, 200);
});
test('student records own attendance; teacher and student actors remain distinct', async () => {
  const m = await meeting(); await req(taskPath(m.id), { id_keanggotaan: members[0].id });
  assert.equal((await req(studentPath(m.id) + '/presensi', attendance(members[0]), 'PUT', s1)).status, 409);
  assert.equal((await req(studentPath(m.id) + '/buka', {}, 'POST', s1)).status, 200);
  let row = await models.pertemuan.findByPk(m.id); assert.equal(row.id_guru_pembuka, null); assert.equal(row.id_siswa_pembuka, students[0].id);
  assert.equal((await req(studentPath(m.id) + '/presensi', attendance(members[0]), 'PUT', s1)).status, 200);
  assert.equal((await req(studentPath(m.id) + '/presensi', attendance(members[0], 'IZIN'), 'PUT', s1)).status, 422);
  assert.equal((await req(studentPath(m.id) + '/presensi', attendance(members[0], 'IZIN', 'Koreksi saat sesi terbuka'), 'PUT', s1)).status, 200);
  row = await models.presensi_ekskul.findOne({ where: { id_pertemuan_ekstrakurikuler: m.id, id_keanggotaan_ekstrakurikuler: members[0].id } });
  assert.equal(row.id_siswa_pencatat, students[0].id); assert.equal(row.id_guru_pencatat, null);
  assert.equal((await req(studentPath(m.id) + '/tutup', {}, 'POST', s1)).status, 200);
  assert.equal((await req(studentPath(m.id) + '/presensi', attendance(members[0], 'HADIR', 'Tidak boleh'), 'PUT', s1)).status, 409);
  assert.equal((await req(`/pembina/pertemuan/${m.id}/presensi`, attendance(members[0], 'HADIR', 'Koreksi oleh guru'), 'PUT')).status, 200);
  await row.reload(); assert.ok(row.id_guru_pencatat); assert.equal(row.id_siswa_pencatat, null);
  assert.equal(await models.presensi_ekskul.count({ where: { id_pertemuan_ekstrakurikuler: m.id } }), 1, 'missing member is not automatically Alfa');
  assert.ok(await models.audit.count({ where: { id_siswa: students[0].id, nama_tabel: 'presensi_ekstrakurikuler' } }));
});
test('registration reviewers recommend but cannot decide; history survives the teacher decision', async () => {
  const path = `/pembina/kegiatan/${period.id}/pengurus-pendaftaran`;
  const p = await req(path, { id_keanggotaan: members[0].id }); assert.equal(p.status, 201, JSON.stringify(p));
  assert.equal((await req(path, { id_keanggotaan: members[0].id })).status, 409);
  assert.equal((await req(path, { id_keanggotaan: members[1].id })).status, 201);
  const applicant = await models.pendaftaran.create({ id_siswa: students[2].id, id_periode_ekstrakurikuler: period.id, tanggal_daftar: new Date(), status_keputusan: 'MENUNGGU' });
  const route = `/student/ekskul-tugas/pendaftaran/${applicant.id}/tinjauan`;
  assert.equal((await req(route, { rekomendasi: 'TERIMA', catatan: '' }, 'POST', s1)).status, 422);
  for (const [rekomendasi, catatan] of [['TOLAK', 'Persyaratan belum sesuai'], ['TERIMA', 'Persyaratan sudah dilengkapi']]) assert.equal((await req(route, { rekomendasi, catatan }, 'POST', s1)).status, 201);
  await applicant.reload(); assert.equal(applicant.status_keputusan, 'MENUNGGU'); assert.equal(applicant.id_guru_pemeriksa, null);
  const teacherList = await req(`/pembina/kegiatan/${period.id}/pendaftaran`); assert.equal(teacherList.data.find(x => x.id === applicant.id).tinjauan.length, 2);
  assert.equal((await req(`/pembina/pendaftaran/${applicant.id}/keputusan`, { keputusan: 'TERIMA' }, 'POST', s1)).status, 403);
  const list = await req(`/student/ekskul-tugas/periode/${period.id}/pendaftaran`, undefined, 'GET', s1); assert.equal(list.status, 200); assert.ok(!JSON.stringify(list.data).includes('hash_kata_sandi'));
  assert.equal((await req(`/pembina/pendaftaran/${applicant.id}/keputusan`, { keputusan: 'TERIMA' })).status, 200);
  assert.equal((await req(route, { rekomendasi: 'TERIMA', catatan: 'Terlambat' }, 'POST', s1)).status, 409);
  assert.equal((await req(`/pembina/pengurus-pendaftaran/${p.data.id}/cabut`, {})).status, 200);
  assert.equal((await req(`/student/ekskul-tugas/periode/${period.id}/pendaftaran`, undefined, 'GET', s1)).status, 403);
});
test('concurrent assignments and revoke versus attendance serialize safely', async () => {
  const m = await meeting();
  const results = await Promise.all([req(taskPath(m.id), { id_keanggotaan: members[0].id }), req(taskPath(m.id), { id_keanggotaan: members[0].id })]);
  assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
  const task = results.find(r => r.status === 201).data;
  await req(studentPath(m.id) + '/buka', {}, 'POST', s1);
  const [ended, recorded] = await Promise.all([req(taskPath(m.id) + '/cabut', { id_penugasan: task.id }), req(studentPath(m.id) + '/presensi', attendance(members[0]), 'PUT', s1)]);
  assert.equal(ended.status, 200); assert.ok([200, 403].includes(recorded.status), JSON.stringify(recorded));
  assert.equal((await req(studentPath(m.id) + '/presensi', attendance(members[1]), 'PUT', s1)).status, 403);
});
test('membership ending removes access immediately and invalid members cannot be assigned', async () => {
  const m = await meeting(); await req(taskPath(m.id), { id_keanggotaan: members[1].id });
  assert.equal((await req(`/pembina/anggota/${members[1].id}/akhiri`, { alasan: 'Berhenti sebagai anggota' })).status, 200);
  assert.equal((await req(studentPath(m.id), undefined, 'GET', s2)).status, 403);
  assert.equal((await req('/student/ekskul-tugas', undefined, 'GET', s2)).data.pertemuan.length, 0);
  assert.equal((await req(taskPath((await meeting()).id), { id_keanggotaan: members[1].id })).status, 403);
  await models.masa.create({ id_keanggotaan_ekstrakurikuler: members[1].id, tanggal_mulai: today() });
  assert.equal((await req(studentPath(m.id), undefined, 'GET', s2)).status, 403, 'bergabung kembali tidak menghidupkan tugas lama');
  const other = await models.anggota.findOne({ where: { id_periode_ekstrakurikuler: { [require('sequelize').Op.ne]: period.id } } });
  assert.equal((await req(taskPath(m.id), { id_keanggotaan: other.id })).status, 403);
});
