const {test,before,after}=require('node:test');const assert=require('node:assert/strict');
const {models,sequelize}=require('../src/models');const zuhur=require('../src/utils/zuhur-attendance');
const {today}=require('../src/controllers/auth.controller');const {rotatingToken,step}=require('../src/utils/qr-window');
let server,base,teacher,parent,students=[],tokens=[],session,day=today();const password=['Contoh','123!'].join('');
async function api(path,token,body){const r=await fetch(base+path,{method:body?'POST':'GET',headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});return{status:r.status,...await r.json()};}
async function login(identity,platform='mobile'){const r=await api('/auth/login',null,{identitas_akun:identity,kata_sandi:password,platform});assert.equal(r.status,200,JSON.stringify(r));return r.data.access_token;}
before(async()=>{
 if(!/^sim_admin_.*_qa$/.test(process.env.DB_NAME||''))throw Error('QA database required');
 server=require('../src/app').listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));base='http://127.0.0.1:'+server.address().port+'/api/v1';
 teacher=await login('contoh.guru');parent=await login('contoh.ortu');
 const seed=await models.siswa.unscoped().findOne({where:{identitas_login:'contoh.siswa'}}),membership=await models.riwayat_kelas.findOne({where:{id_siswa:seed.id}}),pr=await models.orang_tua.findOne({where:{identitas_login:'contoh.ortu'}});
 for(const [i,gender,religion] of [[0,'P','ISLAM'],[1,'L','ISLAM'],[2,'P','KRISTEN'],[3,null,null]]){
  const s=await models.siswa.create({nama:'Siswa uji Zuhur '+i,nisn:'881100000'+i,identitas_login:'qa.zuhur.'+Date.now()+'.'+i,hash_kata_sandi:seed.hash_kata_sandi,status_siswa:'AKTIF',status_akun:'AKTIF',jenis_kelamin:gender,agama:religion});
  students.push(s);await models.riwayat_kelas.create({id_siswa:s.id,id_kelas:membership.id_kelas,tanggal_mulai:day});
  await models.hubungan.create({id_orang_tua:pr.id,id_siswa:s.id,jenis_hubungan:'WALI',tanggal_mulai:day});tokens.push(await login(s.identitas_login));
 }
 await models.sesi.update({tanggal:'2099-12-31'},{where:{tanggal:day,jenis_sesi:'ZUHUR'}});
});
after(async()=>{if(server)await new Promise(r=>server.close(r));await sequelize.close();});

test('new Zuhur snapshots Muslim participants; excludes non-Muslim and unknown religion',async()=>{
 const r=await api('/guru/presensi/sesi',teacher,{jenis_sesi:'ZUHUR',berlaku_menit:5});assert.equal(r.status,201,JSON.stringify(r));session=await models.sesi.unscoped().findByPk(r.data.sesi.id);
 const members=await models.peserta_zuhur.findAll({where:{id_sesi_presensi_sekolah:session.id}});const ids=members.map(x=>x.id_siswa);
 assert.ok(ids.includes(students[0].id));assert.ok(ids.includes(students[1].id));assert.ok(!ids.includes(students[2].id));assert.ok(!ids.includes(students[3].id));
});
test('only female Muslim participant can declare; confirmation and authentication required',async()=>{
 const path='/student/attendance/zuhur/'+session.id+'/berhalangan';
 assert.equal((await api(path,tokens[0],{})).status,422);
 assert.equal((await api(path,tokens[1],{konfirmasi:true})).status,403);
 assert.equal((await api(path,tokens[2],{konfirmasi:true})).status,403);
 assert.equal((await api(path,tokens[3],{konfirmasi:true})).status,403);
 const originalStart=session.qr_aktif_mulai;
 await session.update({qr_aktif_mulai:new Date(Date.now()+60_000)});
 const info=await api('/student/attendance/zuhur',tokens[0]);assert.equal(info.data.window,'TERJADWAL');assert.equal(info.data.can_declare,true);
 const good=await api(path,tokens[0],{konfirmasi:true});assert.equal(good.status,201,JSON.stringify(good));assert.equal(good.data.status_kehadiran,'PENGECUALIAN_SAH');
 await session.update({qr_aktif_mulai:originalStart});
 assert.equal((await api(path,tokens[0],{konfirmasi:true})).status,409);
 assert.equal((await api('/student/attendance/zuhur',tokens[0])).data.can_declare,false);
});
test('snapshot survives profile changes; expiry is idempotent and never overwrites declarations',async()=>{
 await students[1].update({agama:'KRISTEN'});
 const t=new Date();await session.update({token_kedaluwarsa:t});
 await zuhur.reconcile();await zuhur.reconcile();
 const rows=await models.presensi.findAll({where:{id_sesi_presensi_sekolah:session.id}});
 assert.equal(rows.find(r=>r.id_siswa===students[0].id).status_kehadiran,'PENGECUALIAN_SAH');
 assert.equal(rows.find(r=>r.id_siswa===students[1].id).status_kehadiran,'TIDAK_SALAT');
 assert.ok(!rows.some(r=>[students[2].id,students[3].id].includes(r.id_siswa)));
 assert.equal(new Set(rows.map(r=>r.id_siswa)).size,rows.length);
});
test('after expiry declarations fail, extending QR allows replacing only automatic absence',async()=>{
 const expired=await api('/student/attendance/zuhur/'+session.id+'/berhalangan',tokens[1],{konfirmasi:true});assert.equal(expired.status,409);
 assert.equal((await api('/guru/presensi/sesi/'+session.id+'/qr/berlaku',teacher,{berlaku_menit:5})).status,200);
 session=await models.sesi.unscoped().findByPk(session.id);const n=step();const code='SIMK-PRESENSI:'+session.id+':'+n+':'+rotatingToken(process.env.AUTH_SECRET,session,n);
 const scan=await api('/student/attendance/scan',tokens[1],{qr_code:code});assert.equal(scan.status,201,JSON.stringify(scan));assert.equal(scan.data.jenis_sesi,'ZUHUR');
 assert.equal((await api('/student/attendance/scan',tokens[1],{qr_code:code})).status,409);
 assert.equal((await api('/student/attendance/scan',tokens[2],{qr_code:code})).status,403);
 assert.equal((await api('/student/attendance/scan',tokens[1],{manual_code:'123456'})).status,422);
});
test('teacher can correct either gender and manual correction is protected from scans',async()=>{
 for(const i of [0,1]){const r=await api('/guru/presensi/sesi/'+session.id+'/koreksi',teacher,{id_siswa:students[i].id,status_kehadiran:i?'PENGECUALIAN_SAH':'HADIR',alasan:'Koreksi berdasarkan pemeriksaan guru'});assert.equal(r.status,200,JSON.stringify(r));}
 const n=step(),code='SIMK-PRESENSI:'+session.id+':'+n+':'+rotatingToken(process.env.AUTH_SECRET,session,n);
 assert.equal((await api('/student/attendance/scan',tokens[0],{qr_code:code})).status,409);
 await session.update({token_kedaluwarsa:new Date()});await zuhur.reconcile();
 assert.equal((await models.presensi.findOne({where:{id_siswa:students[0].id,id_sesi_presensi_sekolah:session.id}})).status_kehadiran,'HADIR');
});
test('history keeps two daily sessions and parent can scope each child without leaking siblings',async()=>{
 const sm=await models.semester.findByPk(session.id_semester);let morning=await models.sesi.findOne({where:{tanggal:day,jenis_sesi:'PAGI'}});
 if(!morning)morning=await models.sesi.create({id_semester:sm.id,id_guru_pembuka:session.id_guru_pembuka,jenis_sesi:'PAGI',tanggal:day,waktu_buka:new Date(),status:'AKTIF'});
 const q='?year='+day.slice(0,4)+'&month='+Number(day.slice(5,7));
 const r=await api('/student/attendance/history'+q,tokens[0]);assert.equal(r.status,200,JSON.stringify(r));
 const same=r.data.calendar_records.filter(x=>x.date===day);assert.deepEqual(new Set(same.map(x=>x.jenis_sesi)),new Set(['PAGI','ZUHUR']));assert.ok(same.every(x=>!x.status_label.includes('Tepat')));
 for(const child of students.slice(0,2)){const p=await api('/parent/attendance'+q+'&child_id='+child.id,parent);assert.equal(p.status,200);assert.equal(p.data.child.id,child.id);assert.ok(p.data.children.length>=2);}
 assert.equal((await api('/parent/attendance'+q+'&child_id=4294967295',parent)).status,403);
 const non=await api('/student/attendance/history'+q,tokens[2]);assert.ok(!non.data.calendar_records.some(x=>x.id_sesi===session.id));
 const hist=await api('/student/attendance/history'+q,tokens[1]);assert.equal(hist.data.stats.alfa,0);assert.ok(hist.data.stats.berhalangan>=1);
});

test('parent dashboard and teacher recap agree with separate Zuhur states and eligible roster',async()=>{
 const result=await api('/parent/dashboard?child_id='+students[1].id,parent);assert.equal(result.status,200,JSON.stringify(result));
 const recap=await api('/guru/presensi/rekap?mulai='+day+'&sampai='+day+'&jenis=ZUHUR',teacher);assert.equal(recap.status,200,JSON.stringify(recap));
 assert.ok(recap.data.some(r=>r.id_siswa===students[0].id));assert.ok(!recap.data.some(r=>r.id_siswa===students[2].id));
 assert.equal(recap.data.find(r=>r.id_siswa===students[1].id).pengecualian_sah,1);
});
test('expiry boundary fills only missing rows and concurrent finalizers remain idempotent',async()=>{
 const end=new Date(Date.now()+1000);
 const row=await models.sesi.create({id_semester:session.id_semester,id_guru_pembuka:session.id_guru_pembuka,jenis_sesi:'ZUHUR',tanggal:'2098-01-01',waktu_buka:new Date(),hash_token_qr:'a'.repeat(64),token_kedaluwarsa:end,status:'AKTIF',aturan_zuhur_baru:true});
 for(const s of students.slice(0,2))await models.peserta_zuhur.create({id_sesi_presensi_sekolah:row.id,id_siswa:s.id});
 await models.presensi.create({id_sesi_presensi_sekolah:row.id,id_siswa:students[0].id,status_kehadiran:'HADIR',metode:'MANUAL',id_guru_pencatat:row.id_guru_pembuka,waktu_presensi:new Date()});
 await sequelize.transaction(async t=>{const locked=await models.sesi.findByPk(row.id,{transaction:t,lock:t.LOCK.UPDATE});assert.equal(await zuhur.finalize(locked,t,new Date(end.getTime()-1)),0);});
 const results=await Promise.all([1,2].map(()=>sequelize.transaction(async t=>{const locked=await models.sesi.findByPk(row.id,{transaction:t,lock:t.LOCK.UPDATE});return zuhur.finalize(locked,t,end);})));assert.deepEqual(results.sort(),[0,1]);
 const rows=await models.presensi.findAll({where:{id_sesi_presensi_sekolah:row.id}});assert.equal(rows.length,2);assert.equal(rows.find(x=>x.id_siswa===students[0].id).status_kehadiran,'HADIR');assert.equal(rows.find(x=>x.id_siswa===students[1].id).status_kehadiran,'TIDAK_SALAT');
});
