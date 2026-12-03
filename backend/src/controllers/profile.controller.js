const {models,sequelize}=require('../models');
const {Op}=require('sequelize');
const {publicUser}=require('../utils/account-access');
const {verifyPassword,hashPassword}=require('../utils/security');
const {revokeAccountSessions}=require('../models/auth-session');
const {createSession}=require('./auth-session.controller');
const fail=require('../utils/api-error');const audit=require('../utils/audit');
const fs=require('node:fs/promises'),path=require('node:path');const {randomUUID}=require('node:crypto');
const root=path.resolve(__dirname,'../../storage/avatars');
const invalid=(message,details)=>fail(422,'VALIDATION_ERROR',message,details);
async function view(req){
 const row=await models[req.user.kind].findByPk(req.user.id);
 const base=await publicUser(req.user.kind,row,req.authPlatform);
 const teacher=req.user.kind==='guru'?await require('./profil-guru.controller').view(row.id):{};
 let kelas=null;if(req.user.kind==='siswa'){const h=await models.riwayat_kelas.findOne({where:{id_siswa:row.id,tanggal_mulai:{[Op.lte]:require('./auth.controller').today()},[Op.or]:[{tanggal_selesai:null},{tanggal_selesai:{[Op.gte]:require('./auth.controller').today()}}]},order:[['tanggal_mulai','DESC']]});kelas=h?await models.kelas.findByPk(h.id_kelas):null;}
 return {...teacher,...base,nama:row.nama,status_akun:row.status_akun,nip:row.identitas_pegawai??null,classroom:kelas?.nama??null};
}
exports.view=view;
exports.show=async(req,res)=>res.set('Cache-Control','no-store').json({data:await view(req)});
exports.update=async(req,res)=>{
 const keys=Object.keys(req.body||{});if(!keys.length||keys.some(k=>!['email','telepon'].includes(k)))throw invalid('Hanya email dan telepon yang dapat diubah sendiri.');
 const data={};for(const k of keys){const value=req.body[k];if(value!=null&&typeof value!=='string')throw invalid('Format kontak tidak valid.');const v=value?.trim()||null;
 if(k==='email'&&v&&(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)||v.length>191))throw invalid('Email tidak valid.',{email:'Periksa format email.'});
 if(k==='telepon'&&v&&!/^\+?[0-9]{8,15}$/.test(v))throw invalid('Telepon harus 8–15 digit.',{telepon:'Nomor telepon tidak valid.'});data[k]=k==='email'?v?.toLowerCase()??null:v;}
 await sequelize.transaction(async t=>{const row=await models[req.user.kind].findByPk(req.user.id,{transaction:t,lock:t.LOCK.UPDATE});const before=Object.fromEntries(keys.map(k=>[k,row[k]]));await row.update(data,{transaction:t});await audit(req,req.user.kind,row.id,before,data,'UBAH_PROFIL',t);});
 return exports.show(req,res);
};
exports.password=async(req,res)=>{
 const {kata_sandi_lama:old,kata_sandi_baru:next,konfirmasi_kata_sandi:confirm}=req.body||{};
 if(typeof old!=='string'||!old||old.length>128)throw invalid('Kata sandi lama wajib diisi.');
 if(typeof next!=='string'||next.length<10||next.length>128||next===old)throw invalid('Kata sandi baru harus berbeda dan sepanjang 10–128 karakter.');
 if(confirm!==next)throw invalid('Konfirmasi kata sandi tidak sama.');
 const tokens=await sequelize.transaction(async t=>{
  const row=await models[req.user.kind].unscoped().findByPk(req.user.id,{transaction:t,lock:t.LOCK.UPDATE});
  if(row.hash_kata_sandi!==req.authAccount.hash_kata_sandi)throw fail(409,'STATE_CONFLICT','Kata sandi sudah berubah. Silakan masuk kembali.');
  if(!await verifyPassword(old,row.hash_kata_sandi))throw invalid('Kata sandi lama tidak sesuai.');
  await row.update({hash_kata_sandi:await hashPassword(next)},{transaction:t});await revokeAccountSessions(req.user.kind,row.id,t);
  await audit(req,req.user.kind,row.id,null,null,'GANTI_KATA_SANDI',t);
  return createSession(req.user.kind,row,req.authPlatform,t);
 });res.set('Cache-Control','no-store').json({data:{...tokens,expires_in:req.authPlatform==='web'?1800:900}});
};
async function replace(req,filename){
 let old;await sequelize.transaction(async t=>{const row=await models[req.user.kind].findByPk(req.user.id,{transaction:t,lock:t.LOCK.UPDATE});old=row.foto_profil;await row.update({foto_profil:filename},{transaction:t});await audit(req,req.user.kind,row.id,{foto_profil:old},{foto_profil:filename},'UBAH_FOTO_PROFIL',t);});
 if(old&&/^[a-f0-9-]+\.jpg$/.test(old))await fs.unlink(path.join(root,old)).catch(()=>{});
}
exports.upload=async(req,res)=>{
 if(!Buffer.isBuffer(req.body)||!req.body.length||req.body.length>2*1024*1024)throw invalid('Foto JPEG/PNG maksimal 2 MB.');
 const sharp=require('sharp');let buffer;
 try{const image=sharp(req.body,{limitInputPixels:16000000,animated:false});const meta=await image.metadata();if(!['jpeg','png'].includes(meta.format)||(meta.pages||1)>1)throw Error('Invalid image');buffer=await image.rotate().resize(512,512,{fit:'inside',withoutEnlargement:true}).flatten({background:'#ffffff'}).jpeg({quality:85}).toBuffer();}catch{throw invalid('Berkas bukan gambar JPEG/PNG yang valid.');}
 const name=randomUUID()+'.jpg';await fs.mkdir(root,{recursive:true});await fs.writeFile(path.join(root,name),buffer,{flag:'wx'});
 try{await replace(req,name);}catch(e){await fs.unlink(path.join(root,name)).catch(()=>{});throw e;}return exports.show(req,res);
};
exports.remove=async(req,res)=>{await replace(req,null);return exports.show(req,res);};
exports.avatar=async(req,res)=>{const row=await models[req.user.kind].findByPk(req.user.id);if(!row.foto_profil||!/^[a-f0-9-]+\.jpg$/.test(row.foto_profil))throw fail(404,'NOT_FOUND','Foto belum tersedia.');res.set('Cache-Control','no-store');res.type('jpeg');try{res.send(await fs.readFile(path.join(root,row.foto_profil)));}catch(e){if(e.code==='ENOENT')throw fail(404,'NOT_FOUND','Foto belum tersedia.');throw e;}};
