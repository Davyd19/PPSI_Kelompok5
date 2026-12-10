const ExcelJS=require('exceljs');const {randomUUID,createHash}=require('node:crypto');const {Op}=require('sequelize');
const {models,sequelize}=require('../models');const Batch=require('../models/student-import-batch');const {clean,validate}=require('../validators/admin.validation');
const {hashPassword}=require('../utils/security');const fail=require('../utils/api-error');const audit=require('../utils/audit');
const {allowedActions,resolveDecisions}=require('../utils/student-import-decisions');
const headers=require('../utils/student-import-format');
const {parse}=require('../utils/student-import-parser');
const editable=['nama','nis','jenis_kelamin','agama','email','telepon'];
const error=msg=>fail(422,'IMPORT_INVALID',msg);
const fingerprint=row=>row?createHash('sha256').update(JSON.stringify(row.toJSON())).digest('hex'):null;
async function lock(t){await models.peran.findOne({where:{kode:'ADMIN'},transaction:t,lock:t.LOCK.UPDATE});}
async function inspect(input,mode,year,t){
 const output=[],nisnCount=new Map(),nisCount=new Map(),loginCount=new Map();
 for(const r of input){for(const [field,map]of [['nisn',nisnCount],['nis',nisCount],['identitas_login',loginCount]]){const value=r.values[field]?.toLowerCase();if(value)map.set(value,(map.get(value)||0)+1);}}
 for(const item of input){let row={line:item.line,nisn:item.values.nisn||'',name:item.values.nama||'',status:'ERROR',errors:[],changes:[],values:Object.fromEntries(Object.entries(item.values).filter(([key])=>key!=='kata_sandi_awal')),issue:item.issue||null};output.push(row);
 try{
  if(item.issue)throw error(item.issue);const v=item.values;if(v.tanggal_masuk&&!v.kelas)throw error('Tanggal masuk hanya digunakan bersama kolom kelas.');if(!/^\d{10}$/.test(v.nisn||''))throw error('NISN harus 10 digit teks; angka nol awal tidak boleh hilang.');
  for(const [field,map]of [['nisn',nisnCount],['nis',nisCount],['identitas_login',loginCount]])if(v[field]&&map.get(v[field].toLowerCase())>1)throw error(field+' berulang dalam file.');
  const current=await models.siswa.findOne({where:{nisn:v.nisn},transaction:t});row.id=current?.id??null;row.fingerprint=fingerprint(current);
  if(v.nis&&await models.siswa.count({where:{nis:v.nis,id:{[Op.ne]:current?.id??0}},transaction:t}))throw error('NIS sudah digunakan siswa lain.');
  const supplied=Object.fromEntries(Object.entries(v).filter(([key,value])=>value!==''&&editable.includes(key)));
  let data;
  if(current){
   if(v.identitas_login&&v.identitas_login.toLowerCase()!==current.identitas_login)throw error('Username siswa lama tidak diubah melalui impor.');
   const patch=clean('siswa',supplied,false);data={...current.toJSON(),...patch};await validate('siswa',data,current.id,t);
   if(v.kelas){const memberships=await models.riwayat_kelas.findAll({where:{id_siswa:current.id,tanggal_selesai:null},include:[{model:models.kelas,as:'kelas'}],transaction:t});if(!memberships.some(m=>m.kelas?.nama===v.kelas&&m.kelas.id_tahun_ajaran===year))throw error('Kelas berbeda; gunakan proses perpindahan kelas.');}
   row.changes=Object.entries(patch).filter(([key,value])=>String(current[key]??'')!==String(value??'')).map(([field,value])=>({field,before:current[field]??null,after:value}));
   row.status=row.changes.length?(mode==='ADD'?'CONFLICT':'UPDATE'):'SKIP';row.data=patch;
   if(row.status==='CONFLICT')row.errors=['NISN sudah terdaftar dengan data berbeda. Pilih Lewati baris atau Gunakan perubahan dari file.'];
  }else{
   if(mode==='UPDATE')throw error('NISN belum terdaftar. Gunakan mode Tambah siswa baru.');
   for(const required of ['nama','jenis_kelamin','agama','identitas_login'])if(!v[required])throw error(required+' wajib diisi untuk siswa baru.');
   if(!v.kata_sandi_awal&&!item.secret)throw error('kata_sandi_awal wajib diisi untuk siswa baru.');
   if(v.kata_sandi_awal&&(v.kata_sandi_awal.length<10||v.kata_sandi_awal.length>128))throw error('Kata sandi awal 10–128 karakter.');
   data=clean('siswa',{...supplied,nisn:v.nisn,identitas_login:v.identitas_login,status_siswa:'AKTIF',status_akun:'AKTIF'},true);await validate('siswa',data,null,t);
   row.status='NEW';row.data=data;
   if(v.kelas){if(!year)throw error('Pilih tahun ajaran sebelum mengimpor kelas.');const kelas=await models.kelas.findOne({where:{nama:v.kelas,id_tahun_ajaran:year,status:'AKTIF'},transaction:t});if(!kelas)throw error('Kelas tidak ditemukan pada tahun ajaran tersebut.');if(!/^\d{4}-\d{2}-\d{2}$/.test(v.tanggal_masuk||''))throw error('Tanggal masuk wajib YYYY-MM-DD untuk penempatan kelas.');row.placement={id_kelas:kelas.id,tanggal_mulai:v.tanggal_masuk,tanggal_selesai:null};const ta=await models.tahun.findByPk(kelas.id_tahun_ajaran,{transaction:t});if(Number.isNaN(Date.parse(v.tanggal_masuk))||new Date(v.tanggal_masuk).toISOString().slice(0,10)!==v.tanggal_masuk||v.tanggal_masuk<ta.tanggal_mulai||v.tanggal_masuk>ta.tanggal_selesai)throw error('Tanggal masuk tidak valid atau di luar tahun ajaran.');}
   row.secret=v.kata_sandi_awal?await hashPassword(v.kata_sandi_awal):item.secret;
  }
 }catch(e){row.status='ERROR';row.errors=[e.message];delete row.secret;delete row.data;}
 }
 return output;
}
const visible=rows=>rows.map(row=>{const {line,nisn,name,status,errors,changes,values}=row;return{line,nisn,name,status,errors,changes,values,allowed_actions:allowedActions(row)};});
exports.template=async(req,res)=>{const w=new ExcelJS.Workbook(),s=w.addWorksheet('Siswa');s.columns=headers.map(h=>({header:h,key:h,width:22,style:{numFmt:'@'}}));s.getRow(1).font={bold:true};res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').attachment('Template_Impor_Siswa.xlsx').send(Buffer.from(await w.xlsx.writeBuffer()));};
exports.preview=async(req,res)=>{
 const mode=req.query.mode||'ADD',year=Number(req.query.year)||null;if(req.query.year && (!Number.isSafeInteger(year)||year<1))throw error('Tahun ajaran tidak sah.');if(year&&!await models.tahun.findByPk(year))throw error('Tahun ajaran tidak ditemukan.');if(!['ADD','UPDATE'].includes(mode))throw error('Mode impor tidak sah.');
 const controller=new AbortController(),cancel=()=>{if(!res.writableEnded)controller.abort();};res.once('close',cancel);let input;
 try{input=await parse(req.body,{signal:controller.signal});}finally{res.off('close',cancel);}
 await Batch.destroy({where:{kedaluwarsa:{[Op.lt]:new Date()}}});
 const rows=await sequelize.transaction(async t=>{await lock(t);return inspect(input,mode,year,t);});
 const batch=await Batch.create({id:randomUUID(),id_guru:req.user.id,kedaluwarsa:new Date(Date.now()+30*60000),payload:JSON.stringify({mode,year,rows})});
 res.json({data:{batch_id:batch.id,rows:visible(rows),valid:rows.every(r=>!['ERROR','CONFLICT'].includes(r.status)),counts:Object.fromEntries(['NEW','UPDATE','SKIP','ERROR','CONFLICT'].map(k=>[k,rows.filter(r=>r.status===k).length]))}});
};
exports.edit=async(req,res)=>{
 const line=Number(req.params.line);
 const allowed=new Set([...headers,'kata_sandi_awal']);
 const changes=req.body;
 if(!Number.isSafeInteger(line)||line<2||!changes||typeof changes!=='object'||Array.isArray(changes)||Object.keys(changes).some(key=>!allowed.has(key))||Object.values(changes).some(value=>typeof value!=='string'||value.length>191))throw error('Isian baris tidak valid.');
 const result=await sequelize.transaction(async t=>{
  await lock(t);
  const batch=await Batch.findByPk(req.params.id,{transaction:t,lock:t.LOCK.UPDATE});
  if(!batch||batch.id_guru!==req.user.id)throw fail(404,'NOT_FOUND','Pratinjau impor tidak ditemukan.');
  if(batch.dipakai||batch.kedaluwarsa<=new Date())throw fail(409,'IMPORT_EXPIRED','Pratinjau sudah selesai atau kedaluwarsa.');
  const payload=JSON.parse(batch.payload);
  const target=payload.rows.find(row=>row.line===line);
  if(!target)throw fail(404,'NOT_FOUND','Baris tidak ditemukan.');
  const input=payload.rows.map(row=>({line:row.line,values:row.line===line?{...row.values,...changes}:row.values,secret:row.line===line&&changes.kata_sandi_awal?null:row.secret,issue:row.line===line?null:row.issue}));
  const rows=await inspect(input,payload.mode,payload.year,t);
  await batch.update({payload:JSON.stringify({...payload,rows})},{transaction:t});
  return rows;
 });
 res.json({data:{batch_id:req.params.id,rows:visible(result),valid:result.every(row=>!['ERROR','CONFLICT'].includes(row.status))}});
};
exports.commit=async(req,res)=>{
 if(req.body?.konfirmasi!==true)throw error('Konfirmasi impor terlebih dahulu.');
 const result=await sequelize.transaction(async t=>{
  await lock(t);const batch=await Batch.findByPk(req.params.id,{transaction:t,lock:t.LOCK.UPDATE});if(!batch||batch.id_guru!==req.user.id)throw fail(404,'NOT_FOUND','Pratinjau impor tidak ditemukan.');if(batch.dipakai)return JSON.parse(batch.hasil);
  if(batch.kedaluwarsa<=new Date())throw fail(409,'IMPORT_EXPIRED','Pratinjau kedaluwarsa. Unggah dan periksa ulang.');const {rows}=JSON.parse(batch.payload);const selected=resolveDecisions(rows,req.body.decisions);
  const counts={created:0,updated:0,skipped:0};
  for(const item of selected){if(item.decision==='SKIP'){counts.skipped++;continue;}const current=await models.siswa.findOne({where:{nisn:item.nisn},transaction:t,lock:t.LOCK.UPDATE});if(fingerprint(current)!==item.fingerprint)throw fail(409,'IMPORT_STALE','Data berubah sejak pratinjau. Unggah dan periksa ulang.');
   if(item.status==='NEW'){
    await validate('siswa',item.data,null,t);const row=await models.siswa.create({...item.data,hash_kata_sandi:item.secret},{transaction:t});await audit(req,'siswa',row.id,null,item.data,'IMPOR_SISWA',t);
    if(item.placement){const placement={...item.placement,id_siswa:row.id};await validate('riwayat_kelas',placement,null,t);const member=await models.riwayat_kelas.create(placement,{transaction:t});await audit(req,'riwayat_kelas',member.id,null,placement,'IMPOR_PENEMPATAN_SISWA',t);}counts.created++;
   }else{await validate('siswa',{...current.toJSON(),...item.data},current.id,t);const before=current.toJSON();await current.update(item.data,{transaction:t});await audit(req,'siswa',current.id,before,current.toJSON(),'IMPOR_PERBARUI_SISWA',t);counts.updated++;}
  }
  await batch.update({dipakai:new Date(),hasil:JSON.stringify(counts),payload:'{}'},{transaction:t});return counts;
 });res.json({data:result});
};
