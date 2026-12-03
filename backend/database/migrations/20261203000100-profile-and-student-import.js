module.exports={
 async up(q,S){
  for(const table of ['guru','siswa','orang_tua'])await q.addColumn(table,'foto_profil',{type:S.STRING(191),allowNull:true});
  await q.addColumn('siswa','email',{type:S.STRING(191),allowNull:true});
  await q.createTable('batch_impor_siswa',{
   id:{type:S.STRING(36),primaryKey:true},id_guru:{type:S.INTEGER.UNSIGNED,allowNull:false,references:{model:'guru',key:'id'},onDelete:'RESTRICT',onUpdate:'RESTRICT'},
   kedaluwarsa:{type:S.DATE(3),allowNull:false},payload:{type:S.TEXT('long'),allowNull:false},dipakai:{type:S.DATE(3),allowNull:true},hasil:{type:S.TEXT,allowNull:true}
  },{engine:'InnoDB',charset:'utf8mb4',collate:'utf8mb4_unicode_ci'});
 },async down(){throw Error('Gunakan migrasi lanjutan untuk mempertahankan profil dan riwayat impor.');}
};
