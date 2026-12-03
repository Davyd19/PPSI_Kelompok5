const {DataTypes:D}=require('sequelize');
module.exports=require('../config/database').define('StudentImportBatch',{
 id:{type:D.STRING(36),primaryKey:true},id_guru:D.INTEGER.UNSIGNED,kedaluwarsa:D.DATE(3),payload:D.TEXT('long'),dipakai:D.DATE(3),hasil:D.TEXT
},{tableName:'batch_impor_siswa',timestamps:false});
