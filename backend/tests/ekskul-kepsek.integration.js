const {test,before,after} = require('node:test');
const assert = require('node:assert/strict');
const {sequelize} = require('../src/models');
const {today} = require('../src/controllers/auth.controller');

let server, base;
before(async () => {
  if (!/_qa$/.test(process.env.DB_NAME || '')) throw new Error('Gunakan database QA.');
  server = require('../src/app').listen(0,'127.0.0.1');
  await new Promise(resolve => server.once('listening',resolve));
  base = `http://127.0.0.1:${server.address().port}/api/v1`;
});
after(async () => {
  if (server) await new Promise(resolve=>server.close(resolve));
  await sequelize.close();
});
async function request(path,{method='GET',body,token}={}) {
  const response = await fetch(base+path,{method,
    headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})},
    body:body?JSON.stringify(body):undefined});
  const type = response.headers.get('content-type') || '';
  const payload = type.includes('json') ? await response.json() : await response.text();
  return {status:response.status,data:payload.data,error:payload.error,text:typeof payload==='string'?payload:null};
}
async function login(identity,platform) {
  const r = await request('/auth/login',{method:'POST',body:{identitas_akun:identity,kata_sandi:'Contoh123!',platform}});
  assert.equal(r.status,200,JSON.stringify(r));
  return r.data.access_token;
}

test('Pembina: alur pertemuan, presensi manual, koreksi, rekap, dan prestasi',async()=>{
  const token = await login('contoh.guru','mobile');
  const web = await login('contoh.kesiswaan','web');
  assert.equal((await request('/pembina/kegiatan',{token:web})).status,403, 'token web ditolak');
  assert.equal((await request('/pembina/kegiatan')).status,401);

  const home = await request('/pembina/kegiatan',{token});
  assert.equal(home.status,200);
  const period = home.data.activities[0];
  assert.ok(period.anggota_aktif >= 1);

  // Pembina membuka/menutup pendaftaran; rentang tanggal tetap dari Admin.
  assert.ok('pendaftaran_mulai' in period && 'pendaftaran_selesai' in period);
  const periodPath = '/pembina/kegiatan/' + period.id;
  const closed = await request(periodPath,{method:'PATCH',token,body:{status_pendaftaran:'DITUTUP'}});
  assert.equal(closed.status,200,JSON.stringify(closed));
  assert.equal(closed.data.status_pendaftaran,'DITUTUP');
  assert.equal((await request(periodPath,{method:'PATCH',token,body:{status_pendaftaran:'SETENGAH'}})).status,422);
  const reopened = await request(periodPath,{method:'PATCH',token,body:{status_pendaftaran:period.status_pendaftaran}});
  assert.equal(reopened.data.status_pendaftaran,period.status_pendaftaran);

  const created = await request(`/pembina/kegiatan/${period.id}/pertemuan`,{method:'POST',token,
    body:{tanggal:today(),jam_mulai:'15:00',jam_selesai:'16:30',lokasi:'Lapangan',agenda:'Uji'}});
  assert.equal(created.status,201,JSON.stringify(created));
  const meeting = created.data.id;
  assert.equal((await request(`/pembina/kegiatan/${period.id}/pertemuan`,{method:'POST',token,
    body:{tanggal:today(),jam_mulai:'16:00',jam_selesai:'15:00',lokasi:'X'}})).status,422);

  // Presensi sebelum sesi dibuka ditolak.
  const list0 = await request(`/pembina/pertemuan/${meeting}/presensi`,{token});
  const member = list0.data.anggota[0].id_keanggotaan;
  assert.equal((await request(`/pembina/pertemuan/${meeting}/presensi`,{method:'PUT',token,
    body:{presensi:[{id_keanggotaan:member,status_kehadiran:'HADIR'}]}})).status,409);

  assert.equal((await request(`/pembina/pertemuan/${meeting}/buka`,{method:'POST',token})).status,200);
  assert.equal((await request(`/pembina/pertemuan/${meeting}/buka`,{method:'POST',token})).status,409);
  assert.equal((await request(`/pembina/pertemuan/${meeting}/presensi`,{method:'PUT',token,
    body:{presensi:[{id_keanggotaan:member,status_kehadiran:'TERLAMBAT'}]}})).status,422);
  const mark = await request(`/pembina/pertemuan/${meeting}/presensi`,{method:'PUT',token,
    body:{presensi:[{id_keanggotaan:member,status_kehadiran:'HADIR'}]}});
  assert.equal(mark.status,200,JSON.stringify(mark));

  assert.equal((await request(`/pembina/pertemuan/${meeting}/tutup`,{method:'POST',token})).status,200);
  const fix = await request(`/pembina/pertemuan/${meeting}/presensi`,{method:'PUT',token,
    body:{presensi:[{id_keanggotaan:member,status_kehadiran:'SAKIT',keterangan:'Surat dokter'}]}});
  assert.equal(fix.data.koreksi,true);

  const recap = await request(`/pembina/kegiatan/${period.id}/rekap`,{token});
  assert.equal(recap.status,200);
  assert.ok(recap.data.total_pertemuan >= 1);

  const win = await request(`/pembina/kegiatan/${period.id}/prestasi`,{method:'POST',token,
    body:{judul:'Juara Uji',tanggal:today(),tingkat_prestasi:'KOTA',hasil_prestasi:'Juara 1',peserta:[home.data.activities[0] && list0.data.anggota[0].id_siswa],nama_tim:'Tim Uji'}});
  assert.equal(win.status,201,JSON.stringify(win));
  assert.equal((await request(`/pembina/kegiatan/${period.id}/prestasi`,{method:'POST',token,
    body:{judul:'X',tanggal:today(),tingkat_prestasi:'GALAKSI',hasil_prestasi:'J',peserta:[1],nama_tim:'T'}})).status,422);
  // Pembina tidak boleh menyentuh periode lain.
  assert.equal((await request('/pembina/kegiatan/999999/anggota',{token})).status,403);
});

test('Kepala Sekolah: dashboard agregat, ringkasan kasus tanpa data pribadi, ekspor CSV',async()=>{
  const signIn = (identitas_akun,platform) => request('/auth/login',{method:'POST',body:{identitas_akun,kata_sandi:'Contoh123!',platform}});
  // Tanpa memilih peran: guru langsung Kesiswaan, Kepala Sekolah memakai akun sendiri dan tidak masuk mobile.
  assert.equal((await signIn('contoh.guru','web')).status,403);
  assert.deepEqual((await signIn('contoh.kesiswaan','web')).data.user.available_roles,['KESISWAAN']);
  assert.deepEqual((await signIn('contoh.kepsek','web')).data.user.available_roles,['KEPALA_SEKOLAH']);
  assert.equal((await signIn('contoh.kepsek','mobile')).status,403);
  const token = await login('contoh.kepsek','web');
  // Guru biasa tidak dapat membuka portal Kepala Sekolah; token mobile juga ditolak.
  assert.equal((await request('/kepala-sekolah/dashboard',{token:await login('contoh.kesiswaan','web')})).status,403);
  assert.equal((await request('/kepala-sekolah/dashboard',{token:await login('contoh.guru','mobile')})).status,403);
  const d = await request('/kepala-sekolah/dashboard',{token});
  assert.equal(d.status,200,JSON.stringify(d));
  for (const key of ['periode','kehadiran','pelanggaran','kasus','ekskul']) assert.ok(key in d.data,key);
  const cases = await request('/kepala-sekolah/kasus',{token});
  assert.equal(cases.status,200);
  assert.ok(!JSON.stringify(cases.data).match(/siswa|nama|isi_internal|ringkasan/i),'tidak membocorkan data pribadi');
  assert.equal((await request('/kepala-sekolah/ekskul',{token})).status,200);
  const csv = await request('/kepala-sekolah/laporan.csv',{token});
  assert.equal(csv.status,200);
  assert.match(csv.text,/"Ringkasan utama"/);
  // Laporan Sekolah: tabel yang sama untuk web, Excel, dan PDF.
  const report = await request('/kepala-sekolah/laporan',{token});
  assert.equal(report.status,200);
  assert.ok(report.data.bagian.length >= 6);
  for (const b of report.data.bagian) assert.ok(Array.isArray(b.kolom) && Array.isArray(b.baris), b.judul);
  assert.ok(!JSON.stringify(report.data).match(/nisn|isi_internal|identitas_login/i),'laporan tanpa data pribadi');
  // Unduhan per halaman: isi mengikuti halaman yang dibuka.
  const titles = { ringkasan: 'Ringkasan utama', kasus: 'Usia kasus aktif', ekskul: 'Ekstrakurikuler per kegiatan' };
  for (const [scope, title] of Object.entries(titles)) {
    const page = await request('/kepala-sekolah/laporan.csv?bagian='+scope,{token});
    assert.equal(page.status,200,scope);
    assert.ok(page.text.includes(title), scope+' memuat '+title);
  }
  assert.ok(!(await request('/kepala-sekolah/laporan.csv?bagian=ekskul',{token})).text.includes('Usia kasus aktif'),'unduhan ekskul hanya berisi ekskul');
  assert.equal((await request('/kepala-sekolah/laporan.pdf?bagian=semua',{token})).status,422);
  for (const [ext, magic, type] of [['xlsx','PK','spreadsheetml'],['pdf','%PDF','application/pdf']]) {
    const res = await fetch(base+'/kepala-sekolah/laporan.'+ext,{headers:{Authorization:'Bearer '+token}});
    assert.equal(res.status,200,ext);
    assert.match(res.headers.get('content-type'),new RegExp(type));
    assert.equal(Buffer.from(await res.arrayBuffer()).subarray(0,magic.length).toString(),magic,ext+' valid');
  }
  assert.equal((await request('/kepala-sekolah/dashboard?tingkat=XIII',{token})).status,422);
});

test('QR ekskul tidak tersedia; menutup sesi mempertahankan Belum Diisi',async()=>{
  const coach=await login('contoh.guru','mobile');
  const student=await login('contoh.siswa','mobile');
  const period=(await request('/pembina/kegiatan',{token:coach})).data.activities[0];
  const created=await request(`/pembina/kegiatan/${period.id}/pertemuan`,{method:'POST',token:coach,body:{tanggal:today(),jam_mulai:'17:00',jam_selesai:'18:00',lokasi:'Aula',agenda:'Uji manual'}});
  const meeting=created.data.id;
  assert.equal((await request(`/pembina/pertemuan/${meeting}/qr`,{method:'POST',token:coach})).status,404);
  assert.equal((await request('/siswa/ekskul/presensi/scan',{method:'POST',token:student,body:{kode:'EKSKUL:1:disabled'}})).status,404);
  await request(`/pembina/pertemuan/${meeting}/buka`,{method:'POST',token:coach});
  await request(`/pembina/pertemuan/${meeting}/tutup`,{method:'POST',token:coach});
  const list=await request(`/pembina/pertemuan/${meeting}/presensi`,{token:coach});
  assert.ok(list.data.anggota.length>0);
  assert.ok(list.data.anggota.every(row=>row.status_kehadiran===null));
  const member=list.data.anggota[0].id_keanggotaan;
  assert.equal((await request(`/pembina/pertemuan/${meeting}/presensi`,{method:'PUT',token:coach,body:{presensi:[{id_keanggotaan:member,status_kehadiran:'HADIR'}]}})).status,409);
});

test('Buka/tutup pendaftaran oleh Pembina terbaca di layar ekskul siswa',async()=>{
  const coach = await login('contoh.guru','mobile');
  const student = await login('contoh.siswa','mobile');
  const period = (await request('/pembina/kegiatan',{token:coach})).data.activities[0];
  const original = period.status_pendaftaran;
  const setStatus = status => request('/pembina/kegiatan/'+period.id,{method:'PATCH',token:coach,body:{status_pendaftaran:status}});
  const listed = async () => (await request('/student/extracurriculars',{token:student})).data.items.find(x=>x.id===period.id);
  try {
    assert.equal((await setStatus('DITUTUP')).status,200);
    assert.equal((await listed()).registration_open,false);
    const closed = await request('/student/extracurriculars/'+period.id+'/register',{method:'POST',token:student,body:{}});
    assert.equal(closed.status,422);
    assert.equal(closed.error.code,'REG_CLOSED');

    assert.equal((await setStatus('DIBUKA')).status,200);
    assert.equal((await listed()).registration_open,true,'status DIBUKA dari Pembina dianggap terbuka');
    // contoh.siswa sudah anggota, jadi lolos cek pendaftaran lalu ditolak karena sudah terdaftar.
    const open = await request('/student/extracurriculars/'+period.id+'/register',{method:'POST',token:student,body:{}});
    assert.equal(open.status,409,JSON.stringify(open));
    assert.equal(open.error.code,'ALREADY_ENROLLED');
  } finally {
    await setStatus(original);
  }
});

test('Profil memuat data kontak dari database',async()=>{
  const me = await request('/auth/me',{token:await login('contoh.siswa','mobile')});
  assert.equal(me.status,200);
  for (const key of ['email','telepon','nisn','nis']) assert.ok(key in me.data,key);
  const teacher = await request('/auth/me',{token:await login('contoh.guru','mobile')});
  assert.equal(teacher.data.email,'guru@example.invalid');
  assert.ok(!('nisn' in teacher.data));
});
