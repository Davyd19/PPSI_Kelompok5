const {test}=require('node:test');const assert=require('node:assert/strict');
const {resettableTables,sequelize}=require('../database/demo-utils');
const {after}=require('node:test');after(()=>sequelize.close());
test('demo reset always preserves migration and seed metadata regardless of MySQL table casing',()=>{
 for(const meta of ['SequelizeMeta','sequelizemeta','SEQUELIZEMETA']){
  assert.deepEqual(resettableTables([{Tables:meta},{Tables:'SequelizeData'},{Tables:'siswa'},{Tables:'guru'}]),['siswa','guru']);
 }
});
