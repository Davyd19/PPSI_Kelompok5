const ExcelJS = require('exceljs');
const { randomUUID, createHash } = require('node:crypto');
const { Op } = require('sequelize');
const { models, sequelize } = require('../models');
const Batch = require('../models/student-import-batch');
const { clean, validate } = require('../validators/admin.validation');
const { hashPassword } = require('../utils/security');
const { parse } = require('../utils/student-import-parser');
const formats = require('../utils/account-import-format');
const fail = require('../utils/api-error');
const audit = require('../utils/audit');
const invalid = message => fail(422, 'IMPORT_INVALID', message);
const hash = row => row ? createHash('sha256').update(JSON.stringify(row.toJSON())).digest('hex') : null;
const fields = ['nama', 'email', 'telepon'];
function kindOf(req) { const kind = req.params.kind; if (!['guru', 'orang_tua'].includes(kind)) throw invalid('Jenis akun tidak sah.'); return kind; }
const view = rows => rows.map(({line,values,status,errors,changes}) => ({line,values,status,errors,changes}));
async function lock(t) { await models.peran.findOne({where:{kode:'ADMIN'},transaction:t,lock:t.LOCK.UPDATE}); }
async function inspect(kind, input, mode, t) {
  const counts = new Map();
  for (const item of input) { const key = item.values.identitas_login?.toLowerCase(); if (key) counts.set(key,(counts.get(key)||0)+1); }
  const role = kind === 'guru' ? await models.peran.findOne({where:{kode:'GURU'},transaction:t}) : null;
  const rows = [];
  for (const item of input) {
    const v = item.values;
    const row = {line:item.line,values:Object.fromEntries(Object.entries(v).filter(([key])=>key!=='kata_sandi_awal')),
      status:'ERROR',errors:[],changes:[],issue:item.issue||null};
    rows.push(row);
    try {
      if (item.issue) throw invalid(item.issue);
      const login = (v.identitas_login||'').trim().toLowerCase();
      if (!login || !v.nama) throw invalid('Username dan nama wajib diisi.');
      if (kind === 'guru' && counts.get(login)>1) throw invalid('Username guru berulang dalam file.');
      if (kind === 'orang_tua' && counts.get(login)>1) {
        const peers = input.filter(x=>x.values.identitas_login?.toLowerCase()===login);
        if (peers.some(x=>fields.some(f=>(x.values[f]||'')!==(v[f]||'')))) throw invalid('Data orang tua dengan username sama harus konsisten pada setiap baris.');
        if (peers.filter(x=>x.values.nisn_anak===v.nisn_anak).length>1) throw invalid('Anak berulang untuk orang tua yang sama.');
      }
      const model = models[kind];
      const byLogin = await model.findOne({where:{identitas_login:login},transaction:t});
      const byId = kind === 'guru' && v.identitas_pegawai ? await model.findOne({where:{identitas_pegawai:v.identitas_pegawai},transaction:t}) : null;
      if (byId && byLogin && byId.id!==byLogin.id || byId && !byLogin) throw invalid('ID pegawai terhubung ke username lain; periksa melalui Data Master.');
      const current = byLogin;
      row.id = current?.id || null; row.fingerprint = hash(current); row.login = login;
      if (mode==='UPDATE' && !current) throw invalid('Akun belum ada. Gunakan mode Tambah.');
      const supplied = Object.fromEntries(fields.filter(f=>v[f]!==undefined && v[f]!=='').map(f=>[f,v[f]]));
      if (kind === 'guru' && v.identitas_pegawai) supplied.identitas_pegawai=v.identitas_pegawai;
      if (current) {
        if (v.kata_sandi_awal) throw invalid('Kata sandi akun lama tidak boleh diubah lewat impor.');
        row.data=clean(kind,supplied,false);
        await validate(kind,{...current.toJSON(),...row.data},current.id,t);
        row.changes=Object.entries(row.data).filter(([key,value])=>String(current[key]??'')!==String(value??'')).map(([field,value])=>({field,before:current[field]??null,after:value}));
      } else {
        const peers = kind==='orang_tua' ? input.filter(x=>x.values.identitas_login?.toLowerCase()===login) : [item];
        const password = v.kata_sandi_awal || peers.find(x=>x.values.kata_sandi_awal)?.values.kata_sandi_awal;
        const secret = item.secret || peers.find(x=>x.secret)?.secret;
        if (!password && !secret) throw invalid('Kata sandi awal wajib untuk akun baru.');
        if (password && (password.length<10 || password.length>128)) throw invalid('Kata sandi awal harus 10–128 karakter.');
        row.data=clean(kind,{...supplied,nama:v.nama,identitas_login:login,status_akun:'AKTIF',...(kind==='guru'?{id_peran_utama:role?.id}: {})},true);
        await validate(kind,row.data,null,t);
        row.secret=password?await hashPassword(password):secret;
      }
      if (kind==='orang_tua') {
        if (!/^\d{10}$/.test(v.nisn_anak||'')) throw invalid('NISN anak harus 10 digit teks.');
        const child=await models.siswa.findOne({where:{nisn:v.nisn_anak},transaction:t});
        if (!child) throw invalid('NISN anak tidak ditemukan.');
        if (!['AYAH','IBU','WALI'].includes(v.jenis_hubungan)) throw invalid('Hubungan harus AYAH, IBU, atau WALI.');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(v.tanggal_mulai||'') || Number.isNaN(Date.parse(v.tanggal_mulai)) || new Date(v.tanggal_mulai).toISOString().slice(0,10)!==v.tanggal_mulai) throw invalid('Tanggal mulai harus YYYY-MM-DD.');
        row.link={id_siswa:child.id,jenis_hubungan:v.jenis_hubungan,tanggal_mulai:v.tanggal_mulai,tanggal_selesai:null};
        const active=current ? await models.hubungan.findOne({where:{id_orang_tua:current.id,id_siswa:child.id,tanggal_selesai:null},transaction:t}) : null;
        if (active && active.jenis_hubungan!==v.jenis_hubungan) throw invalid('Hubungan aktif anak berbeda; perbarui melalui Data Master.');
        row.linkExists=!!active;
      }
      const changed=row.changes.length || kind==='orang_tua' && !row.linkExists;
      row.status=current ? changed ? mode==='ADD'?'CONFLICT':'UPDATE' : 'SKIP' : 'NEW';
      if (row.status==='CONFLICT') row.errors=['Akun sudah ada dengan perubahan. Pilih Lewati atau Timpa saat menyimpan.'];
    } catch (e) { row.status='ERROR'; row.errors=[e.message]; delete row.data; delete row.secret; }
  }
  return rows;
}
exports.template=async(req,res)=>{
  const kind=kindOf(req), w=new ExcelJS.Workbook(), sheet=w.addWorksheet(kind==='guru'?'Guru':'Orang Tua');
  sheet.columns=formats[kind].map(name=>({header:name,key:name,width:24,style:{numFmt:'@'}}));sheet.getRow(1).font={bold:true};
  res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').attachment(`Template_Impor_${kind}.xlsx`).send(Buffer.from(await w.xlsx.writeBuffer()));
};
exports.preview=async(req,res)=>{
  const kind=kindOf(req),mode=req.query.mode||'ADD';if(!['ADD','UPDATE'].includes(mode))throw invalid('Mode impor tidak sah.');
  const controller=new AbortController(), cancel=()=>{if(!res.writableEnded)controller.abort();};res.once('close',cancel);let input;
  try{input=await parse(req.body,{signal:controller.signal,kind});}finally{res.off('close',cancel);}
  await Batch.destroy({where:{kedaluwarsa:{[Op.lt]:new Date()}}});
  const rows=await sequelize.transaction(async t=>{await lock(t);return inspect(kind,input,mode,t);});
  const batch=await Batch.create({id:randomUUID(),id_guru:req.user.id,kedaluwarsa:new Date(Date.now()+30*60000),payload:JSON.stringify({kind,mode,rows})});
  res.json({data:{batch_id:batch.id,rows:view(rows)}});
};
exports.edit=async(req,res)=>{
  const kind=kindOf(req),line=Number(req.params.line),changes=req.body;
  if(!Number.isSafeInteger(line)||line<2||!changes||typeof changes!=='object'||Array.isArray(changes)||Object.keys(changes).some(key=>!formats[kind].includes(key))||Object.values(changes).some(value=>typeof value!=='string'||value.length>191))throw invalid('Isian baris tidak sah.');
  const rows=await sequelize.transaction(async t=>{
    await lock(t);const batch=await Batch.findByPk(req.params.id,{transaction:t,lock:t.LOCK.UPDATE});
    if(!batch||batch.id_guru!==req.user.id)throw fail(404,'NOT_FOUND','Pratinjau tidak ditemukan.');
    if(batch.dipakai||batch.kedaluwarsa<=new Date())throw fail(409,'IMPORT_EXPIRED','Pratinjau kedaluwarsa.');
    const payload=JSON.parse(batch.payload);if(payload.kind!==kind)throw invalid('Jenis impor berbeda.');
    if(!payload.rows.some(row=>row.line===line))throw fail(404,'NOT_FOUND','Baris tidak ditemukan.');
    const input=payload.rows.map(row=>({line:row.line,values:row.line===line?{...row.values,...changes}:row.values,
      secret:row.line===line&&changes.kata_sandi_awal?null:row.secret,issue:row.line===line?null:row.issue}));
    const fresh=await inspect(kind,input,payload.mode,t);await batch.update({payload:JSON.stringify({...payload,rows:fresh})},{transaction:t});return fresh;
  });res.json({data:{batch_id:req.params.id,rows:view(rows)}});
};
exports.commit=async(req,res)=>{
  const kind=kindOf(req);if(req.body?.konfirmasi!==true)throw invalid('Konfirmasi impor terlebih dahulu.');
  const result=await sequelize.transaction(async t=>{
    await lock(t);const batch=await Batch.findByPk(req.params.id,{transaction:t,lock:t.LOCK.UPDATE});
    if(!batch||batch.id_guru!==req.user.id)throw fail(404,'NOT_FOUND','Pratinjau tidak ditemukan.');
    if(batch.dipakai)return JSON.parse(batch.hasil);
    if(batch.kedaluwarsa<=new Date())throw fail(409,'IMPORT_EXPIRED','Pratinjau kedaluwarsa.');
    const payload=JSON.parse(batch.payload);if(payload.kind!==kind)throw invalid('Jenis impor berbeda.');
    const choices=req.body.decisions||{};if(!choices||typeof choices!=='object'||Array.isArray(choices))throw invalid('Pilihan konflik tidak sah.');
    const rows=payload.rows;
    if(Object.keys(choices).some(line=>!rows.some(row=>String(row.line)===line && row.status==='CONFLICT')||!['SKIP','OVERWRITE'].includes(choices[line])))throw invalid('Pilihan konflik tidak sah.');
    if(rows.some(row=>row.status==='ERROR'||row.status==='CONFLICT'&&!choices[row.line]))throw invalid('Selesaikan semua baris dan konflik sebelum menyimpan.');
    const counts={created:0,updated:0,skipped:0};const accounts=new Map();
    for(const row of rows){
      if(row.status==='SKIP'||row.status==='CONFLICT'&&choices[row.line]==='SKIP'){counts.skipped++;continue;}
      let account=accounts.get(row.login);
      if(!account){
        const current=await models[kind].findOne({where:{identitas_login:row.login},transaction:t,lock:t.LOCK.UPDATE});
        if(hash(current)!==row.fingerprint)throw fail(409,'IMPORT_STALE','Akun berubah sejak pratinjau. Unggah ulang.');
        if(current){await validate(kind,{...current.toJSON(),...row.data},current.id,t);const before=current.toJSON();
          if(row.changes.length){await current.update(row.data,{transaction:t});await audit(req,kind,current.id,before,current.toJSON(),'IMPOR_PERBARUI_AKUN',t);counts.updated++;}
          account=current;
        }else{await validate(kind,row.data,null,t);account=await models[kind].create({...row.data,hash_kata_sandi:row.secret},{transaction:t});
          await audit(req,kind,account.id,null,row.data,'IMPOR_AKUN',t);counts.created++;}
        accounts.set(row.login,account);
      }
      if(kind==='orang_tua'){
        const active=await models.hubungan.findOne({where:{id_orang_tua:account.id,id_siswa:row.link.id_siswa,tanggal_selesai:null},transaction:t,lock:t.LOCK.UPDATE});
        if(Boolean(active)!==row.linkExists || active && active.jenis_hubungan!==row.link.jenis_hubungan)
          throw fail(409,'IMPORT_STALE','Hubungan anak berubah sejak pratinjau. Unggah ulang.');
        if(!row.linkExists){const link={...row.link,id_orang_tua:account.id};
          await validate('hubungan',link,null,t);const created=await models.hubungan.create(link,{transaction:t});
          await audit(req,'hubungan',created.id,null,link,'IMPOR_HUBUNGAN_ANAK',t);}
      }
    }
    await batch.update({dipakai:new Date(),hasil:JSON.stringify(counts),payload:'{}'},{transaction:t});return counts;
  });res.json({data:result});
};
