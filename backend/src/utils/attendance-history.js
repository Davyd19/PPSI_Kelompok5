const {models,sequelize}=require('../models');
const {QueryTypes}=require('sequelize');
const {jakartaDate,fmtTime,fmtDateLong,ID_MONTHS_FULL}=require('../controllers/student/helpers');
const labels={HADIR:'Hadir',TERLAMBAT:'Terlambat (data lama)',IZIN:'Izin',SAKIT:'Sakit',ALFA:'Alfa',PENGECUALIAN_SAH:'Berhalangan',TIDAK_SALAT:'Tidak Salat',BELUM_DIISI:'Belum Diisi'};
async function history(studentId,query){
 const now=jakartaDate().split('-').map(Number);let year=Number(query.year),month=Number(query.month);
 if(!Number.isInteger(year)||year<2000||year>2100)year=now[0];if(!Number.isInteger(month)||month<1||month>12)month=now[1];
 const start=year+'-'+String(month).padStart(2,'0')+'-01',end=year+'-'+String(month).padStart(2,'0')+'-'+new Date(year,month,0).getDate();
 const jenis=['PAGI','ZUHUR'].includes(query.jenis)?query.jenis:'ALL';
 const rows=await sequelize.query("SELECT DISTINCT ss.*,p.id AS presensi_id,p.status_kehadiran,p.waktu_presensi,p.metode,p.id_guru_pencatat,p.keterangan FROM sesi_presensi_sekolah ss LEFT JOIN presensi_sekolah p ON p.id_sesi_presensi_sekolah=ss.id AND p.id_siswa=:student WHERE ss.tanggal BETWEEN :start AND :end AND (:jenis = 'ALL' OR ss.jenis_sesi=:jenis) AND ((ss.jenis_sesi='ZUHUR' AND ss.aturan_zuhur_baru=1 AND EXISTS(SELECT 1 FROM peserta_sesi_zuhur zp WHERE zp.id_sesi_presensi_sekolah=ss.id AND zp.id_siswa=:student)) OR ((ss.jenis_sesi<>'ZUHUR' OR ss.aturan_zuhur_baru=0) AND (p.id IS NOT NULL OR EXISTS(SELECT 1 FROM riwayat_kelas_siswa r JOIN kelas c ON c.id=r.id_kelas JOIN semester sm ON sm.id_tahun_ajaran=c.id_tahun_ajaran WHERE sm.id=ss.id_semester AND r.id_siswa=:student AND r.tanggal_mulai<=ss.tanggal AND (r.tanggal_selesai IS NULL OR r.tanggal_selesai>=ss.tanggal))))) ORDER BY ss.tanggal,ss.jenis_sesi",{replacements:{student:studentId,start,end,jenis},type:QueryTypes.SELECT});
 const stats={hadir:0,telat:0,izin:0,sakit:0,alfa:0,berhalangan:0,tidak_salat:0,belum_diisi:0};
 const count=(state)=>{const key={HADIR:'hadir',TERLAMBAT:'telat',IZIN:'izin',SAKIT:'sakit',ALFA:'alfa',PENGECUALIAN_SAH:'berhalangan',TIDAK_SALAT:'tidak_salat',BELUM_DIISI:'belum_diisi'}[state];if(key)stats[key]++;};
 const records=rows.map(s=>{const status=s.status_kehadiran||'BELUM_DIISI';count(status);return {id_sesi:s.id,day:Number(s.tanggal.slice(8,10)),date:s.tanggal,jenis_sesi:s.jenis_sesi,jenis_label:s.jenis_sesi==='ZUHUR'?'Salat Zuhur':'Presensi Masuk',status,status_label:labels[status]||status,date_formatted:fmtDateLong(s.tanggal),check_in_time:fmtTime(s.waktu_presensi),check_out_time:null,verification_method:s.id_guru_pencatat?'Dicatat atau dikoreksi guru':({QR:'Pindai QR',QR_SCAN:'Pindai QR',MANUAL:'Dicatat atau dikoreksi guru',OTOMATIS_ZUHUR:'Dicatat saat QR berakhir',PERNYATAAN_SISWI:'Pernyataan Berhalangan'})[s.metode]||'-',keterangan:s.keterangan,presensi_id:s.presensi_id};});
 const denominator=records.filter(r=>!['PENGECUALIAN_SAH','BELUM_DIISI'].includes(r.status)).length;
 stats.rate_percentage=denominator?Math.round((stats.hadir+stats.telat)/denominator*1000)/10:0;
 const siswa=await models.siswa.findByPk(studentId);
 return {current_year:year,current_month:month,month_name:ID_MONTHS_FULL[month-1]+' '+year,jenis_filter:jenis,stats,calendar_records:records,selected_detail:records.find(r=>r.day===Number(query.day))||null,zuhur_notice:!siswa.agama?'Lengkapi data agama melalui Admin untuk kepesertaan Zuhur.':siswa.agama!=='ISLAM'?'Tidak wajib mengikuti presensi Salat Zuhur.':null,legend:Object.entries(labels).filter(([k])=>k!=='TERLAMBAT').map(([key,label])=>({key,label}))};
}
module.exports={history,labels};
