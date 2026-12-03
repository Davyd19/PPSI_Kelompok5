const {Op,QueryTypes}=require('sequelize');
const {models,sequelize}=require('../models');
const audit=require('./audit');
// Snapshot hanya untuk sesi yang dibuat setelah migrasi, tanpa menebak agama historis.
const eligibility=(sessionAlias,studentExpr)=>"("+sessionAlias+".jenis_sesi<>'ZUHUR' OR "+sessionAlias+".aturan_zuhur_baru=0 OR EXISTS(SELECT 1 FROM peserta_sesi_zuhur zp WHERE zp.id_sesi_presensi_sekolah="+sessionAlias+".id AND zp.id_siswa="+studentExpr+"))";
async function snapshot(session,t){
 if(session.jenis_sesi!=='ZUHUR'||!session.aturan_zuhur_baru)return;
 const rows=await sequelize.query("SELECT DISTINCT r.id_siswa FROM riwayat_kelas_siswa r JOIN kelas c ON c.id=r.id_kelas JOIN semester sm ON sm.id_tahun_ajaran=c.id_tahun_ajaran JOIN siswa s ON s.id=r.id_siswa WHERE sm.id=:semester AND s.agama='ISLAM' AND s.status_siswa='AKTIF' AND r.tanggal_mulai<=:day AND (r.tanggal_selesai IS NULL OR r.tanggal_selesai>=:day)",{replacements:{semester:session.id_semester,day:session.tanggal},type:QueryTypes.SELECT,transaction:t});
 if(rows.length)await models.peserta_zuhur.bulkCreate(rows.map(r=>({id_sesi_presensi_sekolah:session.id,id_siswa:r.id_siswa})),{transaction:t,ignoreDuplicates:true});
}
async function finalize(session,t,now=new Date(),forced=false){
 if(!session.aturan_zuhur_baru||session.jenis_sesi!=='ZUHUR'||session.zuhur_finalisasi_pada)return 0;
 if(!forced&&(!session.token_kedaluwarsa||new Date(session.token_kedaluwarsa)>now))return 0;
 const participants=await models.peserta_zuhur.findAll({where:{id_sesi_presensi_sekolah:session.id},transaction:t});
 let changed=0;
 for(const member of participants){
  const [row,created]=await models.presensi.findOrCreate({where:{id_sesi_presensi_sekolah:session.id,id_siswa:member.id_siswa},defaults:{status_kehadiran:'TIDAK_SALAT',metode:'OTOMATIS_ZUHUR',waktu_presensi:null,keterangan:'Belum tercatat saat waktu QR Zuhur berakhir.'},transaction:t});
  if(created){await audit({},'presensi',row.id,null,row.toJSON(),'FINALISASI_ZUHUR',t);changed++;}
 }
 await session.update({zuhur_finalisasi_pada:now},{transaction:t});return changed;
}
async function reconcile(){
 const sessions=await models.sesi.findAll({attributes:['id'],where:{aturan_zuhur_baru:true,jenis_sesi:'ZUHUR',zuhur_finalisasi_pada:null,token_kedaluwarsa:{[Op.lte]:new Date()}}});
 let changed=0;
 for(const candidate of sessions)await sequelize.transaction(async t=>{const row=await models.sesi.findByPk(candidate.id,{transaction:t,lock:t.LOCK.UPDATE});changed+=await finalize(row,t);});
 return changed;
}
module.exports={eligibility,snapshot,finalize,reconcile};

async function readiness(day,semesterId,t){
 const rows=await sequelize.query("SELECT DISTINCT s.id,s.agama,s.jenis_kelamin FROM siswa s JOIN riwayat_kelas_siswa r ON r.id_siswa=s.id JOIN kelas c ON c.id=r.id_kelas JOIN semester sm ON sm.id_tahun_ajaran=c.id_tahun_ajaran WHERE sm.id=:semester AND s.status_siswa='AKTIF' AND r.tanggal_mulai<=:day AND (r.tanggal_selesai IS NULL OR r.tanggal_selesai>=:day)",{replacements:{semester:semesterId,day},type:QueryTypes.SELECT,transaction:t});
 return {eligible:rows.filter(r=>r.agama==='ISLAM').length,incomplete:rows.filter(r=>!r.agama||!r.jenis_kelamin).length,total:rows.length};
}
module.exports.readiness=readiness;
