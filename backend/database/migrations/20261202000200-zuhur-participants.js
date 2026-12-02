module.exports={
 async up(q,S){
  for(const name of ['jenis_kelamin','agama'])await q.addColumn('siswa',name,{type:S.STRING(191),allowNull:true});
  await q.addColumn('sesi_presensi_sekolah','aturan_zuhur_baru',{type:S.BOOLEAN,allowNull:false,defaultValue:false});
  await q.addColumn('sesi_presensi_sekolah','zuhur_finalisasi_pada',{type:S.DATE(3),allowNull:true});
  await q.createTable('peserta_sesi_zuhur',{
   id:{type:S.INTEGER.UNSIGNED,autoIncrement:true,primaryKey:true,allowNull:false},
   id_sesi_presensi_sekolah:{type:S.INTEGER.UNSIGNED,allowNull:false,references:{model:'sesi_presensi_sekolah',key:'id'},onDelete:'RESTRICT',onUpdate:'RESTRICT'},
   id_siswa:{type:S.INTEGER.UNSIGNED,allowNull:false,references:{model:'siswa',key:'id'},onDelete:'RESTRICT',onUpdate:'RESTRICT'}
  },{engine:'InnoDB',charset:'utf8mb4',collate:'utf8mb4_unicode_ci'});
  await q.addIndex('peserta_sesi_zuhur',['id_sesi_presensi_sekolah','id_siswa'],{unique:true,name:'uq_peserta_zuhur'});
  const [checks]=await q.sequelize.query("SELECT CONSTRAINT_NAME FROM information_schema.CHECK_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=DATABASE() AND CHECK_CLAUSE LIKE '%status_kehadiran%'");
  for(const c of checks){
   const [tables]=await q.sequelize.query('SELECT TABLE_NAME FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=DATABASE() AND CONSTRAINT_NAME=:name',{replacements:{name:c.CONSTRAINT_NAME}});
   if(tables[0]?.TABLE_NAME==='presensi_sekolah')await q.removeConstraint('presensi_sekolah',c.CONSTRAINT_NAME);
  }
  await q.sequelize.query("ALTER TABLE presensi_sekolah ADD CONSTRAINT presensi_CK_status_zuhur CHECK(status_kehadiran IN ('HADIR','TERLAMBAT','IZIN','SAKIT','ALFA','PENGECUALIAN_SAH','TIDAK_SALAT'))");
  await q.sequelize.query("ALTER TABLE siswa ADD CONSTRAINT siswa_CK_kelamin CHECK(jenis_kelamin IS NULL OR jenis_kelamin IN ('L','P'))");
  await q.sequelize.query("ALTER TABLE siswa ADD CONSTRAINT siswa_CK_agama CHECK(agama IS NULL OR agama IN ('ISLAM','KRISTEN','KATOLIK','HINDU','BUDDHA','KHONGHUCU','KEPERCAYAAN','LAINNYA'))");
 },async down(){throw Error('Gunakan migrasi lanjutan; riwayat Zuhur dipertahankan.');}
};
