const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const {models,sequelize}=require('../src/models');
const audit=require('../src/utils/audit');
const {today}=require('../src/controllers/auth.controller');
let server,base,admin,parent,bk,studentToken,parentRow,children=[],noticeIds=[];
const suffix=require('node:crypto').randomBytes(5).toString('hex');
const password=['Contoh','123!'].join('');
async function api(path,token,body,method=body?'POST':'GET'){
  const r=await fetch(base+path,{method,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
  return {status:r.status,...await r.json()};
}
async function login(name,platform='mobile'){
  const r=await api('/auth/login',null,{identitas_akun:name,kata_sandi:password,platform});assert.equal(r.status,200,JSON.stringify(r));return r.data.access_token;
}
before(async()=>{
  if(!/^sim_admin_.*_qa$/.test(process.env.DB_NAME||''))throw Error('Dedicated QA database required');
  server=require('../src/app').listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));base='http://127.0.0.1:'+server.address().port+'/api/v1';
  admin=await login('contoh.admin','web');bk=await login('contoh.bk');studentToken=await login('contoh.siswa');
  const created=await api('/admin/orang_tua',admin,{nama:'Orang Tua QA '+suffix,identitas_login:'qa.parent.'+suffix,kata_sandi:password,status_akun:'AKTIF'});
  assert.equal(created.status,201,JSON.stringify(created));parentRow=created.data;parent=await login(parentRow.identitas_login);
});
after(async()=>{if(server)await new Promise(r=>server.close(r));await sequelize.close();});

test('Admin links a new child atomically from the parent side and both workspaces agree',async()=>{
  for(let n=0;n<2;n++){
    const identity='qa.child.'+suffix+'.'+n;
    const r=await api('/admin/workflows/child-link',admin,{id_orang_tua:parentRow.id,siswa:{nama:'Anak QA '+n,nisn:(Date.now()+n).toString().slice(-10),identitas_login:identity,kata_sandi:password,status_siswa:'AKTIF',status_akun:'AKTIF'},jenis_hubungan:'WALI',tanggal_mulai:today()});
    assert.equal(r.status,201,JSON.stringify(r));children.push(await models.siswa.findOne({where:{identitas_login:identity}}));
  }
  const p=await api('/admin/orang_tua/'+parentRow.id+'/workspace',admin);assert.equal(p.data.relations.find(g=>g.resource==='hubungan').total,2);
  for(const c of children){const s=await api('/admin/siswa/'+c.id+'/workspace',admin);assert.equal(s.data.relations.find(g=>g.resource==='hubungan').total,1);}
  const dupe=await api('/admin/workflows/child-link',admin,{id_orang_tua:parentRow.id,id_siswa:children[0].id,jenis_hubungan:'WALI',tanggal_mulai:today()});assert.ok([409,422].includes(dupe.status));
  const failed=await api('/admin/workflows/child-link',admin,{id_orang_tua:parentRow.id,siswa:{nama:'Rollback QA',nisn:'abc',identitas_login:'qa.rollback.'+suffix,kata_sandi:password,status_siswa:'AKTIF',status_akun:'AKTIF'},jenis_hubungan:'TIDAK_VALID',tanggal_mulai:today()});
  assert.equal(failed.status,422);assert.equal(await models.siswa.count({where:{identitas_login:'qa.rollback.'+suffix}}),0);
});

test('attendance notifications use the actual child, deduplicate events, and disappear on rollback',async()=>{
  const session=await models.sesi.findOne();assert.ok(session);
  for(const child of children)await sequelize.transaction(async t=>{
    const row=await models.presensi.create({id_siswa:child.id,id_sesi_presensi_sekolah:session.id,status_kehadiran:'HADIR',metode:'QR',waktu_presensi:new Date()},{transaction:t});
    const event=await audit({user:{kind:'siswa',id:child.id}},'presensi',row.id,null,row.toJSON(),'PRESENSI_QR',t);
    await require('../src/utils/business-notifications')({key:'presensi',id:row.id,before:null,after:row.toJSON(),action:'PRESENSI_QR',eventId:event.id,transaction:t});
    const n=await models.notifikasi.findOne({where:{kunci_kejadian:'audit:'+event.id},transaction:t});noticeIds.push(n.id);
    assert.equal(await models.penerima.count({where:{id_notifikasi:n.id},transaction:t}),1);
  });
  const before=await models.notifikasi.count();
  await assert.rejects(sequelize.transaction(async t=>{
    const row=await models.presensi.findOne({where:{id_siswa:children[0].id},transaction:t});
    await row.update({status_kehadiran:'SAKIT'},{transaction:t});
    await audit({user:{kind:'siswa',id:children[0].id}},'presensi',row.id,{status_kehadiran:'HADIR'},row.toJSON(),'UBAH_PRESENSI',t);
    throw Error('Rollback QA');
  }),/Rollback QA/);assert.equal(await models.notifikasi.count(),before);
  const all=await api('/parent/notifications',parent);assert.equal(all.status,200);
  const items=all.data.groups.flatMap(g=>g.items);assert.equal(items.length,2);assert.deepEqual(new Set(items.map(i=>i.child_name)),new Set(children.map(c=>c.nama)));
  const one=await api('/parent/notifications?child_id='+children[0].id,parent);assert.equal(one.data.groups.flatMap(g=>g.items).length,1);
  const wrong=await api('/parent/notifications/'+items.find(i=>i.child_id===children[1].id).id+'?child_id='+children[0].id,parent);assert.equal(wrong.status,404);
  assert.equal((await api('/parent/notifications?child_id=invalid',parent)).status,422);
});

test('read state respects child filter; another recipient and ended relationship cannot read details',async()=>{
  let all=await api('/parent/notifications',parent);const items=all.data.groups.flatMap(g=>g.items);
  assert.equal((await api('/parent/notifications/read-all?child_id='+children[0].id,parent,{})).status,200);
  all=await api('/parent/notifications',parent);assert.equal(all.data.unread_count,1);
  const otherParent=await login('contoh.ortu');assert.equal((await api('/parent/notifications/'+items[0].id,otherParent)).status,404);
  assert.equal((await api('/student/notifications/'+items[0].id,studentToken)).status,404);
  const child=children[1], note=items.find(i=>i.child_id===child.id);
  await models.hubungan.update({tanggal_mulai:'2020-01-01',tanggal_selesai:'2020-01-02'},{where:{id_orang_tua:parentRow.id,id_siswa:child.id}});
  assert.equal((await api('/parent/notifications/'+note.id,parent)).status,404);
  all=await api('/parent/notifications',parent);assert.equal(all.data.groups.flatMap(g=>g.items).length,1);
});

test('BK creates counseling without violations, links same-student reports and explicitly shares only the schedule',async()=>{
  const created=await api('/guru-bk/kasus',bk,{id_siswa:children[0].id,sumber_pengajuan:'KONSELING',alasan_pembukaan:'RAHASIA_ALASAN_QA'});assert.equal(created.status,201,JSON.stringify(created));
  const handlingId=created.data.id,path='/guru-bk/kasus/'+handlingId;
  const rule=await models.aturan.findOne(),teacher=await models.guru.findOne({where:{identitas_login:'contoh.guru'}});
  const report=await models.laporan.create({id_siswa:children[0].id,id_versi_aturan_penanganan:rule.id,id_guru_pelapor:teacher.id,waktu_kejadian:new Date(),uraian:'Bahan laporan QA',status_verifikasi:'TERVERIFIKASI',status_tindak_lanjut:'BELUM_DITANGANI'});
  const linked=await api(path+'/laporan?sumber=PENANGANAN',bk,{id_laporan:report.id});assert.equal(linked.status,200,JSON.stringify(linked));assert.equal((await api(path+'/laporan?sumber=PENANGANAN',bk,{id_laporan:report.id})).status,409);
  const plan={tujuan:'RAHASIA_TUJUAN_QA',bentuk_kegiatan:'RAHASIA_BENTUK_QA',jadwal:new Date(Date.now()+86400000).toISOString(),rencana_tindak_lanjut:'RAHASIA_RENCANA_QA'};
  const count=await models.notifikasi.count();assert.equal((await api(path+'/rencana-konseling?sumber=PENANGANAN',bk,plan)).status,200);assert.equal(await models.notifikasi.count(),count);
  assert.equal((await api(path+'/rencana-konseling?sumber=PENANGANAN',bk,{...plan,dibagikan_ke_orang_tua:true})).status,200);
  const notes=await api('/parent/notifications?child_id='+children[0].id,parent);const text=JSON.stringify(notes);assert.ok(text.includes('Jadwal pendampingan'));assert.ok(!text.includes('RAHASIA'));
  const shared=await api('/parent/counseling/'+handlingId+'?child_id='+children[0].id,parent);assert.equal(shared.status,200);assert.ok(!JSON.stringify(shared).includes('RAHASIA'));assert.ok(shared.data.upcoming_session);
  const siswa=await login(children[0].identitas_login);const studentData=await api('/student/counseling',siswa);assert.ok(!JSON.stringify(studentData).includes('RAHASIA'));
  assert.equal((await api('/guru-bk/kasus',studentToken,{id_siswa:children[0].id,sumber_pengajuan:'KONSELING',alasan_pembukaan:'Tes'})).status,403);
});

test('student badge notification is independent of parent inbox and unread state',async()=>{
  const row=await models.pencapaian.findOne({where:{id_siswa:children[0].id}});
  const level=await models.level.findOne();assert.ok(level);
  const award=row||await models.pencapaian.create({id_siswa:children[0].id,id_level_badge:level.id,waktu_diperoleh:new Date(),aktif:true,waktu_perubahan_status:new Date()});
  const count=await models.penerima.count({where:{id_orang_tua:parentRow.id}});
  await sequelize.transaction(t=>audit({},'pencapaian',award.id,null,{aktif:true},'BERI_BADGE',t));
  const siswa=await login(children[0].identitas_login);let list=await api('/student/notifications',siswa);assert.ok(list.data.groups.flatMap(g=>g.items).some(i=>i.target?.kind==='BADGE'));
  const item=list.data.groups.flatMap(g=>g.items).find(i=>i.target?.kind==='BADGE');assert.equal((await api('/student/notifications/'+item.id,siswa)).status,200);
  list=await api('/student/notifications',siswa);assert.equal(list.data.unread_count,0);assert.equal(await models.penerima.count({where:{id_orang_tua:parentRow.id}}),count);
});

test('verified violation notifies parents without copying verification notes',async()=>{
  const ks=await login('contoh.kesiswaan','web'), rule=await models.aturan.findOne(), teacher=await models.guru.findOne();
  const report=await models.laporan.create({id_siswa:children[0].id,id_versi_aturan_penanganan:rule.id,id_guru_pelapor:teacher.id,waktu_kejadian:new Date(),uraian:'Laporan verifikasi QA',status_verifikasi:'MENUNGGU',status_tindak_lanjut:'BELUM_DITANGANI'});
  const result=await api('/kesiswaan/reports/'+report.id+'/verify',ks,{status_verifikasi:'TERVERIFIKASI',catatan:'Catatan pemeriksaan QA yang tidak disalin ke notifikasi'});
  assert.equal(result.status,200,JSON.stringify(result));
  const n=await models.notifikasi.findOne({where:{id_siswa_terkait:children[0].id,judul:'Laporan pelanggaran telah diverifikasi'},order:[['id','DESC']]});
  assert.ok(n);assert.ok(!n.isi.includes('Catatan pemeriksaan QA'));assert.equal(await models.penerima.count({where:{id_notifikasi:n.id,id_orang_tua:parentRow.id}}),1);
});

test('student registration serializes duplicate requests and permits rejoining after the membership ends',async()=>{
  const year=await models.tahun.findOne({where:{aktif:true}}),coach=await models.guru.findOne({where:{identitas_login:'contoh.pembina'}});
  const club=await models.ekskul.create({nama:'Daftar ulang QA '+suffix,status:'AKTIF'});
  const period=await models.periode_ekskul.create({id_ekstrakurikuler:club.id,id_tahun_ajaran:year.id,status_pendaftaran:'DIBUKA',status_kegiatan:'AKTIF'});
  await models.pembina.create({id_guru:coach.id,id_periode_ekstrakurikuler:period.id,tanggal_mulai:year.tanggal_mulai});
  const siswa=await login(children[0].identitas_login),teacher=await login('contoh.pembina');
  const register='/student/extracurriculars/'+period.id+'/register';
  const results=await Promise.all([api(register,siswa,{}),api(register,siswa,{})]);assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  let reg=await models.pendaftaran.findOne({where:{id_siswa:children[0].id,id_periode_ekstrakurikuler:period.id,status_keputusan:'MENUNGGU'}});
  assert.equal((await api('/pembina/pendaftaran/'+reg.id+'/keputusan',teacher,{keputusan:'TERIMA'})).status,200);
  let detail=await api('/student/extracurriculars/'+period.id,siswa);assert.equal(detail.data.is_registered,true);
  const member=await models.anggota.findOne({where:{id_siswa:children[0].id,id_periode_ekstrakurikuler:period.id}});
  // The fixture represents an established membership beginning before today.
  const yesterday=new Date(Date.parse(today()+'T00:00:00Z')-86400000).toISOString().slice(0,10);
  await models.masa.update({tanggal_mulai:yesterday},{where:{id_keanggotaan_ekstrakurikuler:member.id}});
  assert.equal((await api('/pembina/anggota/'+member.id+'/akhiri',teacher,{alasan:'Mengakhiri masa lama QA'})).status,200);
  detail=await api('/student/extracurriculars/'+period.id,siswa);assert.equal(detail.data.is_registered,false);
  assert.equal((await api(register,siswa,{})).status,200);
  reg=await models.pendaftaran.findOne({where:{id_siswa:children[0].id,id_periode_ekstrakurikuler:period.id,status_keputusan:'MENUNGGU'}});
  assert.equal((await api('/pembina/pendaftaran/'+reg.id+'/keputusan',teacher,{keputusan:'TERIMA'})).status,200);
  assert.equal(await models.anggota.count({where:{id_siswa:children[0].id,id_periode_ekstrakurikuler:period.id}}),1);
  assert.equal(await models.masa.count({where:{id_keanggotaan_ekstrakurikuler:member.id}}),2);
  const list=await api('/student/notifications',siswa);assert.ok(list.data.groups.flatMap(g=>g.items).some(i=>i.target?.kind==='EKSKUL'&&i.target.id===period.id));
});
