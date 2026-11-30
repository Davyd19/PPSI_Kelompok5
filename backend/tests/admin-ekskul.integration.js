const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { sequelize, models } = require('../src/models');
const { today } = require('../src/controllers/auth.controller');
let server, base, admin, pembina, kesiswaan, period, club, year, teacher, student, member;
const suffix = require('node:crypto').randomBytes(4).toString('hex');
async function request(path, body, method = body ? 'POST' : 'GET', token = admin) {
  const r = await fetch(base + path, { method, headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, ...await r.json() };
}
async function login(name, platform) {
  const r = await request('/auth/login', { identitas_akun: name, kata_sandi: 'Contoh123!', platform }, 'POST', null);
  assert.equal(r.status, 200, JSON.stringify(r)); return r.data.access_token;
}
const body = changes => ({ tanggal: today(), jam_mulai: '15:00', jam_selesai: '16:00', lokasi: 'Lapangan QA', agenda: 'Latihan ' + suffix, ...changes });
async function create(changes = {}) {
  const r = await request(`/admin/periode-ekskul/${period.id}/pertemuan`, body(changes));
  assert.equal(r.status, 201, JSON.stringify(r)); return r.data;
}
before(async () => {
  if (!/^sim_admin_.*_qa$/.test(process.env.DB_NAME || '')) throw Error('Gunakan database Admin QA terpisah.');
  server = require('../src/app').listen(0, '127.0.0.1'); await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}/api/v1`;
  admin = await login('contoh.admin', 'web'); kesiswaan = await login('contoh.kesiswaan', 'web');
  teacher = await models.guru.findOne({ where: { identitas_login: 'contoh.pembina' } });
  student = await models.siswa.findOne({ where: { identitas_login: 'contoh.siswa' } });
  year = await models.tahun.findOne({ where: { aktif: true } });
  club = (await request('/admin/ekskul', { nama: 'Klub Integrasi ' + suffix, deskripsi: 'Data QA', status: 'AKTIF' })).data;
  const p = await request('/admin/periode_ekskul', { id_ekstrakurikuler: club.id, id_tahun_ajaran: year.id, kapasitas: null, pendaftaran_mulai: null, pendaftaran_selesai: null, status_pendaftaran: 'DITUTUP', status_kegiatan: 'AKTIF' });
  assert.equal(p.status, 201, JSON.stringify(p)); period = p.data;
  assert.equal((await request('/admin/pembina', { id_guru: teacher.id, id_periode_ekstrakurikuler: period.id, tanggal_mulai: year.tanggal_mulai, tanggal_selesai: null })).status, 201);
  pembina = await login('contoh.pembina', 'mobile');
  member = await models.anggota.create({ id_siswa: student.id, id_periode_ekstrakurikuler: period.id });
  await models.masa.create({ id_keanggotaan_ekstrakurikuler: member.id, tanggal_mulai: year.tanggal_mulai, tanggal_selesai: null, alasan_berakhir: null });
});
after(async () => { if (server) { server.closeAllConnections(); await new Promise(r => server.close(r)); } await sequelize.close(); });

test('Admin detail keeps all periods and linked teachers without exposing account secrets', async () => {
  const r = await request(`/admin/ekskul/${club.id}/workspace`);
  assert.equal(r.status, 200); assert.ok(r.data.periods.some(p => p.id === period.id));
  const legacy = await request(`/admin/periode_ekskul/${period.id}/workspace`);
  assert.equal(legacy.data.row.id_ekstrakurikuler, club.id);
  assert.ok(legacy.data.relations[0].rows.some(p => p.id_guru === teacher.id));
  assert.ok(!JSON.stringify(r.data).includes('hash_kata_sandi'));
});
test('Agenda is shared by web Admin and assigned Pembina mobile', async () => {
  const m = await create();
  const visible = await request(`/pembina/kegiatan/${period.id}/pertemuan`, undefined, 'GET', pembina);
  assert.ok(visible.data.some(r => r.id === m.id));
  const update = await request(`/admin/pertemuan-ekskul/${m.id}`, { lokasi: 'Aula QA', agenda: 'Pembaruan Admin' }, 'PATCH');
  assert.equal(update.status, 200, JSON.stringify(update));
  const updated = await request(`/pembina/kegiatan/${period.id}/pertemuan`, undefined, 'GET', pembina);
  assert.equal(updated.data.find(r => r.id === m.id).lokasi, 'Aula QA');
  const mobile = await request(`/pembina/kegiatan/${period.id}/pertemuan`, body({ agenda: 'Dibuat Pembina' }), 'POST', pembina);
  assert.equal(mobile.status, 201, JSON.stringify(mobile));
  const listed = await request(`/admin/periode-ekskul/${period.id}/pertemuan?q=Dibuat%20Pembina`);
  assert.equal(listed.data[0].id, mobile.data.id);
});
test('Agenda validation enforces year, real dates, time order and permitted fields on both platforms', async () => {
  for (const patch of [{ tanggal: '2000-01-01' }, { tanggal: '2026-02-30' }, { jam_selesai: '14:00' }, { jam_mulai: '25:00' }, { lokasi: '' }, { status_presensi: 'DIBUKA' }]) {
    const r = await request(`/admin/periode-ekskul/${period.id}/pertemuan`, body(patch)); assert.equal(r.status, 422, JSON.stringify(r));
  }
  assert.equal((await request(`/pembina/kegiatan/${period.id}/pertemuan`, body({ tanggal: '2000-01-01' }), 'POST', pembina)).status, 422);
  for (const tanggal of [year.tanggal_mulai, year.tanggal_selesai]) await create({ tanggal });
  const m = await create();
  assert.equal((await request(`/admin/pertemuan-ekskul/${m.id}`, { id_periode_ekstrakurikuler: 999 }, 'PATCH')).status, 422);
  assert.equal((await request(`/admin/periode-ekskul/2147483647/pertemuan`)).status, 404);
  assert.equal((await request(`/admin/pertemuan-ekskul/2147483647`, { agenda: 'Tidak ada' }, 'PATCH')).status, 404);
});
test('Cancel requires a reason, preserves history and is visible on mobile', async () => {
  const m = await create();
  assert.equal((await request(`/admin/pertemuan-ekskul/${m.id}/batal`, {})).status, 422);
  assert.equal((await request(`/admin/pertemuan-ekskul/${m.id}/batal`, { alasan_batal: 'Jadwal sekolah berubah' })).status, 200);
  assert.equal((await request(`/admin/pertemuan-ekskul/${m.id}`, { lokasi: 'Tidak boleh' }, 'PATCH')).status, 409);
  assert.equal((await request(`/admin/pertemuan-ekskul/${m.id}/batal`, { alasan_batal: 'Ulang' })).status, 409);
  const r = await request(`/pembina/kegiatan/${period.id}/pertemuan`, undefined, 'GET', pembina);
  assert.equal(r.data.find(r => r.id === m.id).status_pertemuan, 'DIBATALKAN');
  assert.ok(await models.audit.count({ where: { nama_tabel: 'pertemuan_ekstrakurikuler', identitas_data: String(m.id), jenis_tindakan: 'BATALKAN_PERTEMUAN' } }));
});
test('Opened, closed, and attendance-bearing meetings cannot be changed', async () => {
  const m = await create();
  assert.equal((await request(`/pembina/pertemuan/${m.id}/buka`, {}, 'POST', pembina)).status, 200);
  for (const [path, data, method] of [[`/admin/pertemuan-ekskul/${m.id}`, { agenda: 'Tidak boleh' }, 'PATCH'], [`/admin/pertemuan-ekskul/${m.id}/batal`, { alasan_batal: 'Tidak boleh' }, 'POST']]) assert.equal((await request(path, data, method)).status, 409);
  assert.equal((await request(`/pembina/pertemuan/${m.id}/tutup`, {}, 'POST', pembina)).status, 200);
  assert.equal((await request(`/admin/pertemuan-ekskul/${m.id}`, { lokasi: 'Terkunci' }, 'PATCH')).status, 409);
  const inconsistent = await create();
  await models.presensi_ekskul.create({ id_pertemuan_ekstrakurikuler: inconsistent.id, id_keanggotaan_ekstrakurikuler: member.id, id_guru_pencatat: teacher.id, status_kehadiran: 'HADIR', waktu_pencatatan: new Date(), keterangan: 'Fixture QA untuk perlindungan riwayat' });
  assert.equal((await request(`/admin/pertemuan-ekskul/${inconsistent.id}`, { agenda: 'Tidak boleh' }, 'PATCH')).status, 409);
  const listed = await request(`/admin/periode-ekskul/${period.id}/pertemuan?limit=100`);
  assert.equal(listed.data.find(r => r.id === inconsistent.id).dapat_diubah, false);
  assert.equal(listed.data.find(r => r.id === inconsistent.id).tercatat, 1);
});
test('Concurrent open and edit serialize on the same meeting row', async () => {
  const m = await create();
  const [opened, edited] = await Promise.all([
    request(`/pembina/pertemuan/${m.id}/buka`, {}, 'POST', pembina),
    request(`/admin/pertemuan-ekskul/${m.id}`, { agenda: 'Perubahan bersamaan' }, 'PATCH'),
  ]);
  assert.equal(opened.status, 200, JSON.stringify(opened));
  assert.ok([200, 409].includes(edited.status), JSON.stringify(edited));
  const final = await models.pertemuan.findByPk(m.id);
  assert.equal(final.status_presensi, 'DIBUKA');
  assert.equal(final.agenda, edited.status === 200 ? 'Perubahan bersamaan' : body().agenda);
  assert.equal((await request(`/admin/pertemuan-ekskul/${m.id}`, { lokasi: 'Setelah dibuka' }, 'PATCH')).status, 409);
});
test('Pagination, search, memberships and role boundaries', async () => {
  for (const value of ['0', '101', 'abc']) assert.equal((await request(`/admin/periode-ekskul/${period.id}/pertemuan?limit=${value}`)).status, 422);
  assert.equal((await request(`/admin/periode-ekskul/${period.id}/anggota?page=0`)).status, 422);
  const list = await request(`/admin/periode-ekskul/${period.id}/pertemuan?limit=1&page=2`);
  assert.equal(list.data.length, 1); assert.equal(list.meta.page, 2);
  const members = await request(`/admin/periode-ekskul/${period.id}/anggota?q=${student.nisn}`);
  assert.equal(members.data[0].siswa.id, student.id); assert.equal(members.data[0].status, 'AKTIF'); assert.equal(members.data[0].masa.length, 1);
  assert.ok(!JSON.stringify(members.data).includes('hash_kata_sandi'));
  assert.equal((await request(`/admin/periode-ekskul/${period.id}/anggota?q=TidakAda${suffix}`)).data.length, 0);
  for (const token of [pembina, kesiswaan, null]) assert.equal((await request(`/admin/periode-ekskul/${period.id}/anggota`, undefined, 'GET', token)).status, token ? 403 : 401);
  assert.equal((await request('/pembina/kegiatan', undefined, 'GET', admin)).status, 403);
  const outsider = await login('contoh.bk', 'mobile');
  assert.equal((await request(`/pembina/kegiatan/${period.id}/pertemuan`, undefined, 'GET', outsider)).status, 403);
});
