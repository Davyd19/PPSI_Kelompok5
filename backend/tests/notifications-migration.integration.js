const {test}=require('node:test');
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const path=require('node:path');
const mysql=require('mysql2/promise');
const {database}=require('../src/config/env');
test('notification migration preserves legacy content, recipients and read timestamps',async()=>{
  if(!/^sim_admin_.*_qa$/.test(process.env.DB_NAME||''))throw Error('QA environment required');
  const db='sim_admin_upgrade_'+require('node:crypto').randomBytes(4).toString('hex')+'_qa';
  const opts={host:database.host,port:database.port,user:database.username,password:database.password};
  const root=await mysql.createConnection(opts);
  await root.query('CREATE DATABASE '+db+' CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');await root.end();
  const env={...process.env,DB_NAME:db},cwd=path.resolve(__dirname,'..');
  const migrate=(extra=[])=>execFileSync(process.execPath,['node_modules/sequelize-cli/lib/sequelize','db:migrate',...extra],{cwd,env,stdio:'pipe'});
  migrate(['--to','20261130000100-ekskul-delegation.js']);
  const c=await mysql.createConnection({...opts,database:db});
  try{
    const [s]=await c.execute('INSERT INTO siswa (nama,nisn,identitas_login,hash_kata_sandi,status_siswa,status_akun) VALUES (?,?,?,?,?,?)',['Siswa Migrasi QA','9999990000','migrasi.qa','unusable-test-hash','AKTIF','AKTIF']);
    const [n]=await c.execute('INSERT INTO notifikasi (jenis,judul,isi,waktu_dibuat) VALUES (?,?,?,?)',['INFO','Informasi lama QA','Isi lama dipertahankan','2026-10-01 00:00:00']);
    await c.execute('INSERT INTO penerima_notifikasi (id_notifikasi,id_siswa,waktu_dibaca) VALUES (?,?,?)',[n.insertId,s.insertId,'2026-10-02 01:00:00']);
    const query='SELECT n.jenis,n.judul,n.isi,n.waktu_dibuat,p.id_siswa,p.waktu_dibaca FROM notifikasi n JOIN penerima_notifikasi p ON p.id_notifikasi=n.id';
    const [before]=await c.query(query);migrate();migrate();const [after]=await c.query(query);assert.deepEqual(after,before);
    const [[legacy]]=await c.query('SELECT id_siswa_terkait,tujuan,identitas_tujuan,kunci_kejadian FROM notifikasi WHERE id=?',[n.insertId]);
    assert.deepEqual(legacy,{id_siswa_terkait:null,tujuan:null,identitas_tujuan:null,kunci_kejadian:null});
    const [columns]=await c.query('SHOW COLUMNS FROM rencana_konseling LIKE "dibagikan_ke_orang_tua"');assert.equal(String(columns[0].Default),'0');
    console.log('Upgrade QA database:',db);
  }finally{await c.end();}
});
