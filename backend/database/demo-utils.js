'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const {createWriteStream} = require('node:fs');
const {spawn} = require('node:child_process');
const net = require('node:net');
const {database, nodeEnv, port} = require('../src/config/env');
const mysql = require('mysql2/promise');
const {sequelize,models,schema} = require('../src/models');
const PASSWORD = ['Sekolah','2026!'].join('');
const DAY = 86400000;
const shift=(s,n)=>new Date(Date.parse(s+'T00:00:00Z')+n*DAY).toISOString().slice(0,10);
const at=(s,time='09:00:00')=>new Date(s+'T'+time+'+07:00');
const asOf=()=>new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Jakarta'});
function assertEnvironment(){
 if(!['development','test'].includes(nodeEnv))throw Error('Demo hanya tersedia pada development/test.');
 assertLocalTarget();
}
function assertLocalTarget(){
 if(!/^[a-z][a-z0-9_]*$/i.test(database.database)||['mysql','sys','information_schema','performance_schema'].includes(database.database.toLowerCase()))throw Error('Database target tidak diizinkan.');
 if(!['localhost','127.0.0.1','::1'].includes(database.host))throw Error('Reset demo dibatasi ke MySQL lokal.');
}
function assertPresentationTarget(target){
 if(nodeEnv!=='production')throw Error('Pengisian presentasi hanya untuk NODE_ENV=production.');
 assertLocalTarget();
 if(!database.password||!database.username||database.username==='root')throw Error('Gunakan akun MySQL aplikasi dengan kata sandi, bukan root.');
 if(!target||target!==database.database)throw Error('Wajib --database='+database.database+' yang sama persis dengan DB_NAME.');
}
async function readPrivatePassword(fileVariable){
 const filename=process.env[fileVariable];
 if(!filename||!path.isAbsolute(filename))throw Error(fileVariable+' harus menunjuk berkas absolut di luar repository.');
 const resolved=path.resolve(filename),project=path.resolve(__dirname,'..');
 if(resolved===project||resolved.startsWith(project+path.sep))throw Error('Berkas sandi harus di luar repository.');
 const stat=await fs.stat(resolved);
 if(!stat.isFile())throw Error('Berkas sandi tidak valid.');
 if(process.platform!=='win32'&&(stat.mode&0o077))throw Error('Hak akses berkas sandi harus 0600.');
 const password=(await fs.readFile(resolved,'utf8')).replace(/[\r\n]+$/,'');
 if(password.length<16||password.length>128||password===PASSWORD||password==='Contoh123!')throw Error('Sandi presentasi/Admin harus unik dan sepanjang 16–128 karakter.');
 return password;
}
async function connection(){return mysql.createConnection({host:database.host,port:database.port,user:database.username,password:database.password,database:database.database,dateStrings:true});}
async function run(cmd,args,{env=process.env,output}={}){
 return new Promise((resolve,reject)=>{let err='';const p=spawn(cmd,args,{cwd:path.resolve(__dirname,'..'),env,windowsHide:true});const stream=output?createWriteStream(output,{flags:'wx',mode:0o600}):null;p.stdout.on('data',b=>{if(stream)stream.write(b);});p.stderr.on('data',b=>{err+=b.toString();});p.on('error',reject);p.on('close',code=>{if(stream)stream.end();code===0?resolve():reject(Error('Perintah '+path.basename(cmd)+' gagal ('+code+'): '+err.slice(0,900)));});});
}
async function ensureOffline(){
 const active=await new Promise(resolve=>{const s=net.createConnection({host:'127.0.0.1',port});s.setTimeout(700);s.on('connect',()=>{s.destroy();resolve(true);});s.on('error',()=>resolve(false));s.on('timeout',()=>{s.destroy();resolve(false);});});
 if(active)throw Error('Hentikan sementara backend pada port '+port+' sebelum menjalankan reset demo.');
}
async function backup(){
 const folder=path.resolve(__dirname,'../storage/backups',database.database,new Date().toISOString().replace(/[:.]/g,'-'));
 await fs.mkdir(folder,{recursive:true,mode:0o700});await fs.chmod(folder,0o700);
 const dump=path.join(folder,'database.sql');
 await run(process.env.MYSQLDUMP_PATH||(process.platform==='win32'?'mysqldump.exe':'mysqldump'),['--host='+database.host,'--port='+database.port,'--user='+database.username,'--single-transaction','--no-tablespaces','--set-gtid-purged=OFF','--hex-blob','--result-file='+dump,database.database],{env:{...process.env,MYSQL_PWD:database.password}});
 await fs.chmod(dump,0o600);
 const sql=await fs.readFile(dump,'utf8');if(sql.length<1000||!sql.includes('CREATE TABLE')||!sql.includes('Dump completed'))throw Error('Cadangan SQL tidak lengkap; reset dibatalkan.');
 const roots=[path.resolve(__dirname,'../storage/avatars'),process.env.PRESTASI_UPLOAD_DIR||path.resolve(__dirname,'../storage/prestasi'),process.env.PELANGGARAN_UPLOAD_DIR||path.resolve(__dirname,'../storage/pelanggaran'),process.env.REPORT_UPLOAD_DIR||path.resolve(__dirname,'../storage/reports'),path.resolve(__dirname,'../uploads/pelanggaran')];
 const uploads=[];for(const [i,source]of roots.entries()){
  try{await fs.stat(source);}catch(e){if(e.code==='ENOENT')continue;throw e;}
  const dest=path.join(folder,'uploads-'+i);await fs.cp(source,dest,{recursive:true,errorOnExist:true,force:false});uploads.push({source:path.resolve(source),backup:dest});
 }
 await fs.writeFile(path.join(folder,'manifest.json'),JSON.stringify({database:database.database,created:new Date().toISOString(),sql:dump,uploads},null,2),{mode:0o600});
 console.log('Cadangan siap: '+folder);return folder;
}
function resettableTables(rows){return rows.map(r=>Object.values(r)[0]).filter(t=>!['sequelizemeta','sequelizedata'].includes(t.toLowerCase()));}
async function truncate(connection){
 const [rows]=await connection.query("SHOW FULL TABLES WHERE Table_type='BASE TABLE'");const tables=resettableTables(rows);
 await connection.query('SET FOREIGN_KEY_CHECKS=0');
 try{for(const table of tables)await connection.query('TRUNCATE TABLE '+connection.escapeId(table));}finally{await connection.query('SET FOREIGN_KEY_CHECKS=1');}
}
async function empty(){const roles=await models.peran.findAll({attributes:['kode']});if(roles.some(r=>!['GURU','ADMIN','KESISWAAN','KEPALA_SEKOLAH','GURU_BK'].includes(r.kode)))throw Error('Peran tidak dikenal; pengisian dibatalkan.');for(const key of Object.keys(schema).filter(k=>k!=='peran'))if(await models[key].count())throw Error('Database sudah berisi data; pengisian dibatalkan tanpa menimpa data.');}
async function counts(){const out={};for(const key of Object.keys(schema))out[key]=await models[key].count();return out;}
module.exports={fs,path,database,models,sequelize,schema,PASSWORD,DAY,shift,at,asOf,assertEnvironment,assertPresentationTarget,readPrivatePassword,connection,run,ensureOffline,backup,truncate,resettableTables,empty,counts};
