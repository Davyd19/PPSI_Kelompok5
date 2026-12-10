const {models,sequelize}=require('../../models');
const {Op}=require('sequelize');
const fail=require('../../utils/api-error');
const audit=require('../../utils/audit');
const {state}=require('../../utils/qr-window');
const {jakartaDate,ensureStudent}=require('./helpers');
exports.zuhurToday=async(req,res)=>{
 ensureStudent(req);const siswa=await models.siswa.findByPk(req.user.id);
 const session=await models.sesi.findOne({where:{jenis_sesi:'ZUHUR',tanggal:jakartaDate(),aturan_zuhur_baru:true}});
 const member=session&&await models.peserta_zuhur.findOne({where:{id_siswa:siswa.id,id_sesi_presensi_sekolah:session.id}});
 const record=session&&await models.presensi.findOne({where:{id_siswa:siswa.id,id_sesi_presensi_sekolah:session.id}});
 const eligible_student=siswa.agama==='ISLAM'&&siswa.jenis_kelamin==='P';
 const window=session?state(session):'BELUM_ADA_SESI';
 res.json({data:{session_id:session?.id??null,eligible:!!member,eligible_student,window,
  can_declare:!!member&&eligible_student&&session.status==='AKTIF'&&window!=='BERAKHIR'&&!record,
  status:record?.status_kehadiran??null,profile_incomplete:!siswa.agama||!siswa.jenis_kelamin}});
};
exports.declareExcused=async(req,res)=>{
 ensureStudent(req);if(req.body?.konfirmasi!==true)throw fail(422,'VALIDATION_ERROR','Konfirmasi pernyataan Berhalangan terlebih dahulu.');
 const sessionId=Number(req.params.id);if(!Number.isSafeInteger(sessionId)||sessionId<1)throw fail(422,'VALIDATION_ERROR','Sesi tidak valid.');
 const result=await sequelize.transaction(async t=>{
  const session=await models.sesi.findByPk(sessionId,{transaction:t,lock:t.LOCK.UPDATE});
  const siswa=await models.siswa.findByPk(req.user.id,{transaction:t,lock:t.LOCK.UPDATE});
  if(!session||session.jenis_sesi!=='ZUHUR'||!session.aturan_zuhur_baru||session.tanggal!==jakartaDate()||session.status!=='AKTIF'||state(session)==='BERAKHIR')throw fail(409,'SESSION_CLOSED','Pernyataan hanya tersedia sejak sesi Zuhur hari ini dibuat sampai sesi berakhir.');
  if(siswa.agama!=='ISLAM'||siswa.jenis_kelamin!=='P')throw fail(403,'FORBIDDEN','Pengajuan Berhalangan hanya tersedia bagi siswi Muslim.');
  if(!await models.peserta_zuhur.count({where:{id_siswa:siswa.id,id_sesi_presensi_sekolah:session.id},transaction:t}))throw fail(403,'FORBIDDEN','Anda bukan peserta sesi Zuhur ini.');
  if(await models.presensi.count({where:{id_siswa:siswa.id,id_sesi_presensi_sekolah:session.id},transaction:t}))throw fail(409,'ALREADY_RECORDED','Presensi sudah tercatat. Hubungi guru untuk koreksi.');
  const row=await models.presensi.create({id_siswa:siswa.id,id_sesi_presensi_sekolah:session.id,status_kehadiran:'PENGECUALIAN_SAH',metode:'PERNYATAAN_SISWI',waktu_presensi:new Date(),keterangan:'Pernyataan Berhalangan oleh siswi.'},{transaction:t});
  await audit(req,'presensi',row.id,null,row.toJSON(),'PERNYATAAN_BERHALANGAN',t);return row;
 });res.status(201).json({data:result});
};
