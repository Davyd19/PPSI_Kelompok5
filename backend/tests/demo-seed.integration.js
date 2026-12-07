const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const fs=require('node:fs');
const path=require('node:path');
const {models,sequelize,schema}=require('../src/models');
const {PASSWORD,database}=require('../database/demo-utils');
let server,base;const tokens={};
before(async()=>{assert.match(database.database,/^sim_admin_demo_.*_qa$/);server=require('../src/app').listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));base='http://127.0.0.1:'+server.address().port+'/api/v1';});
after(async()=>{if(server)await new Promise(r=>server.close(r));await sequelize.close();});
async function api(route,token,body){const r=await fetch(base+route,{method:body?'POST':'GET',headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,...await r.json()};}
async function login(name,platform){const r=await api('/auth/login',null,{identitas_akun:name,kata_sandi:process.env.PRESENTATION_TEST_PASSWORD||PASSWORD,platform});assert.equal(r.status,200,r.error?.message);return r.data.access_token;}
test('dataset has exact identities, classes, family links and no example identities',async()=>{
 assert.equal(await models.guru.count(),24);assert.equal(await models.siswa.count(),180);assert.equal(await models.orang_tua.count(),160);assert.equal(await models.kelas.count(),6);assert.equal(await models.hubungan.count(),200);
 for(const [k,spec]of Object.entries(schema)){assert.ok(await models[k].count()>0,'Empty demo module: '+k);if(!spec.fields.some(f=>f.name==='identitas_login'))continue;const all=await models[k].findAll({attributes:['identitas_login']});assert.ok(all.every(a=>!a.identitas_login.startsWith('contoh.')));}
 const [rows]=await sequelize.query('SELECT c.id,COUNT(h.id) n FROM kelas c LEFT JOIN riwayat_kelas_siswa h ON h.id_kelas=c.id AND h.tanggal_mulai<=CURRENT_DATE AND (h.tanggal_selesai IS NULL OR h.tanggal_selesai>=CURRENT_DATE) GROUP BY c.id');assert.ok(rows.every(r=>Number(r.n)===30));
});
test('all nine actor workspaces login with one main role and live duties',async()=>{
 const actors=[['admin','admin','web','/admin/overview'],['ks','ratna.puspita','web','/kesiswaan/dashboard'],['head','arif.rahman','web','/kepala-sekolah/laporan?bagian=ringkasan'],['guru','andi.prasetyo','mobile','/guru/profil'],['bk','siti.rahmawati','mobile','/guru-bk/kasus'],['wali','hendra.saputra','mobile','/wali-kelas/kasus'],['pembina','yusuf.hidayat','mobile','/pembina/kegiatan'],['student','naufal.pratama','mobile','/student/dashboard'],['parent','rizal.pratama','mobile','/parent/dashboard']];
 for(const [key,identity,platform,route]of actors){tokens[key]=await login(identity,platform);const r=await api(route,tokens[key]);assert.equal(r.status,200,identity+': '+r.error?.message);}
 const multi=await api('/auth/me',await login('budi.santoso','mobile'));assert.equal(multi.status,200);assert.ok(JSON.stringify(multi.data).includes('WALI_KELAS'));assert.ok(JSON.stringify(multi.data).includes('PEMBINA_EKSTRAKURIKULER'));
});
test('student badges are earned from source and remain mixed with progress',async()=>{
 const r=await api('/student/badges',tokens.student);assert.equal(r.status,200);assert.ok(r.data.some(b=>b.diperoleh));assert.ok(r.data.some(b=>!b.diperoleh));
 const src=await models.siswa.findOne({where:{identitas_login:'naufal.pratama'}});assert.ok(await models.presensi.count({where:{id_siswa:src.id}})>50);
});
test('family privacy, queues, schedules and attachments are backed by actual records',async()=>{
 const parent=await api('/parent/notifications',tokens.parent);assert.equal(parent.status,200);assert.ok(parent.data.groups.length);const r=await api('/kesiswaan/proposals?status=MENUNGGU',tokens.ks);assert.equal(r.status,200);
 for(const key of ['lampiran','lampiran_laporan']){const rows=await models[key].findAll();for(const row of rows){const folder=key==='lampiran'?'prestasi':'pelanggaran';const file=path.resolve(__dirname,'../storage',folder,row.lokasi_berkas);assert.ok(fs.existsSync(file),file);const head=fs.readFileSync(file).subarray(0,5);if(row.jenis_berkas==='image/jpeg')assert.equal(head.subarray(0,3).toString('hex'),'ffd8ff');else assert.equal(head.toString(),'%PDF-');}}
 const submissions=await models.pengajuan_prestasi.findAll();assert.deepEqual(new Set(submissions.map(row=>row.status)),new Set(['DRAF','MENUNGGU','DITOLAK','DITERIMA']));
 const approved=submissions.find(row=>row.status==='DITERIMA');assert.ok(approved.id_portofolio);assert.ok(fs.existsSync(path.resolve(__dirname,'../storage/prestasi',approved.lokasi_berkas)));
 const wrong=await api('/admin/overview',tokens.student);assert.equal(wrong.status,403);
});
test('rerunning seed and reset without matching target cannot change a populated database',async()=>{
 const before=await models.siswa.count();const env={...process.env,NODE_ENV:'test'};
 let r=spawnSync(process.execPath,['database/seed-demo.js'],{cwd:path.resolve(__dirname,'..'),env,encoding:'utf8'});assert.notEqual(r.status,0);assert.match(r.stderr,/Database berisi data/);
 r=spawnSync(process.execPath,['database/reset-demo.js','--database=wrong_target'],{cwd:path.resolve(__dirname,'..'),env,encoding:'utf8'});assert.notEqual(r.status,0);assert.equal(await models.siswa.count(),before);
 r=spawnSync(process.execPath,['database/seed-demo.js'],{cwd:path.resolve(__dirname,'..'),env:{...env,NODE_ENV:'production'},encoding:'utf8'});assert.notEqual(r.status,0);assert.match(r.stderr,/development/);
});

test('demo identities and Zuhur snapshots match current official attributes',async()=>{
 const [incomplete]=await sequelize.query("SELECT id FROM siswa WHERE agama IS NULL OR jenis_kelamin IS NULL");assert.equal(incomplete.length,0);
 assert.equal(await models.guru.count({where:{identitas_login:'admin'}}),1);assert.equal(await models.guru.count({where:{identitas_login:'rina.maharani'}}),0);
 const [foreign]=await sequelize.query("SELECT p.id FROM presensi_sekolah p JOIN sesi_presensi_sekolah ss ON ss.id=p.id_sesi_presensi_sekolah JOIN siswa s ON s.id=p.id_siswa WHERE ss.jenis_sesi='ZUHUR' AND ss.aturan_zuhur_baru=1 AND s.agama<>'ISLAM'");assert.equal(foreign.length,0);
 const [missing]=await sequelize.query("SELECT zp.id FROM peserta_sesi_zuhur zp JOIN sesi_presensi_sekolah ss ON ss.id=zp.id_sesi_presensi_sekolah LEFT JOIN presensi_sekolah p ON p.id_sesi_presensi_sekolah=ss.id AND p.id_siswa=zp.id_siswa WHERE ss.zuhur_finalisasi_pada IS NOT NULL AND p.id IS NULL");assert.equal(missing.length,0);
 const [excused]=await sequelize.query("SELECT p.id FROM presensi_sekolah p JOIN sesi_presensi_sekolah ss ON ss.id=p.id_sesi_presensi_sekolah JOIN siswa s ON s.id=p.id_siswa WHERE ss.jenis_sesi='ZUHUR' AND p.status_kehadiran='PENGECUALIAN_SAH' AND (s.jenis_kelamin<>'P' OR s.agama<>'ISLAM')");assert.equal(excused.length,0);
});
