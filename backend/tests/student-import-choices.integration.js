const {test,before,after}=require('node:test');const assert=require('node:assert/strict');const ExcelJS=require('exceljs');
const {models,sequelize}=require('../src/models');let server,base,token,pupil,original;
async function api(route,body){const raw=Buffer.isBuffer(body);const r=await fetch(base+route,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':raw?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'application/json'}:{})},...(body?{body:raw?body:JSON.stringify(body)}:{})});return{status:r.status,...await r.json()};}
async function preview(rows,mode='ADD'){const w=new ExcelJS.Workbook(),s=w.addWorksheet('Siswa');const headers=['nisn','nama','jenis_kelamin','agama','identitas_login','kata_sandi_awal','email'];s.addRow(headers);for(const row of rows)s.addRow(headers.map(k=>row[k]??''));return api('/admin/student-import/preview?mode='+mode,Buffer.from(await w.xlsx.writeBuffer()));}
const fresh=n=>({nisn:'66330000'+String(n).padStart(2,'0'),nama:'Nadia Lestari '+n,jenis_kelamin:'P',agama:'ISLAM',identitas_login:'qa.pilihan.'+n,kata_sandi_awal:'UjiSekolah123!'});
const commit=(id,decisions)=>api('/admin/student-import/'+id+'/commit',{konfirmasi:true,...(decisions===undefined?{}:{decisions})});
before(async()=>{assert.match(process.env.DB_NAME||'',/^sim_admin_.*_qa$/);server=require('../src/app').listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));base='http://127.0.0.1:'+server.address().port+'/api/v1';let r=await api('/auth/login',{identitas_akun:'contoh.admin',kata_sandi:['Contoh','123!'].join(''),platform:'web'});assert.equal(r.status,200);token=r.data.access_token;pupil=await models.siswa.unscoped().findOne({where:{identitas_login:'contoh.siswa'}});original=pupil.toJSON();});
after(async()=>{if(server)await new Promise(r=>server.close(r));await sequelize.close();});
test('ADD conflict exposes safe differences; explicit apply preserves username and password',async()=>{
 const p=await preview([{nisn:pupil.nisn,nama:'Nama dari Excel',email:'siswa@uji.invalid',kata_sandi_awal:'BukanReset123!'}]);assert.equal(p.status,200);assert.equal(p.data.valid,false);assert.equal(p.data.counts.CONFLICT,1);assert.equal(p.data.rows[0].status,'CONFLICT');assert.deepEqual(p.data.rows[0].allowed_actions,['APPLY','SKIP']);assert.ok(p.data.rows[0].changes.some(c=>c.field==='nama'));assert.equal(p.data.rows[0].data,undefined);assert.equal((await commit(p.data.batch_id)).status,422);assert.equal((await pupil.reload()).nama,original.nama);
 const r=await commit(p.data.batch_id,[{line:2,action:'APPLY'}]);assert.equal(r.status,200,JSON.stringify(r));assert.deepEqual(r.data,{created:0,updated:1,skipped:0});await pupil.reload();assert.equal(pupil.nama,'Nama dari Excel');assert.equal(pupil.identitas_login,original.identitas_login);assert.equal(pupil.hash_kata_sandi,original.hash_kata_sandi);assert.deepEqual((await commit(p.data.batch_id,[{line:2,action:'SKIP'}])).data,r.data);
});
test('skip existing conflicts and new rows without any account mutation or deletion',async()=>{
 const p=await preview([{nisn:pupil.nisn,nama:'Jangan terapkan'},fresh(1),fresh(2)]);assert.equal(p.data.rows[0].status,'CONFLICT');await pupil.update({nama:'Perubahan Admin setelah pratinjau'});
 const r=await commit(p.data.batch_id,[{line:2,action:'SKIP'},{line:3,action:'SKIP'}]);assert.equal(r.status,200,JSON.stringify(r));assert.deepEqual(r.data,{created:1,updated:0,skipped:2});assert.equal((await pupil.reload()).nama,'Perubahan Admin setelah pratinjau');assert.equal(await models.siswa.count({where:{nisn:fresh(1).nisn}}),0);assert.equal(await models.siswa.count({where:{nisn:fresh(2).nisn}}),1);
});
test('UPDATE rows can be skipped and the existing account remains unchanged',async()=>{
 const p=await preview([{nisn:pupil.nisn,nama:'Pembaruan yang dilewati'}],'UPDATE');assert.equal(p.data.rows[0].status,'UPDATE');const r=await commit(p.data.batch_id,[{line:2,action:'SKIP'}]);assert.equal(r.status,200);assert.equal(r.data.skipped,1);assert.equal((await pupil.reload()).nama,'Perubahan Admin setelah pratinjau');
});
test('invalid values, repeated NISN and cross-account username cannot be bypassed with row choices',async()=>{
 for(const rows of [[{...fresh(4),agama:'TIDAK_SAH'}],[fresh(5),fresh(5)],[{...fresh(6),identitas_login:'contoh.guru'}]]){
  const p=await preview(rows);assert.equal(p.data.rows[0].status,'ERROR');assert.deepEqual(p.data.rows[0].allowed_actions,[]);assert.equal((await commit(p.data.batch_id,[{line:2,action:'SKIP'}])).status,422);assert.equal((await commit(p.data.batch_id,[{line:2,action:'APPLY'}])).status,422);
 }
});
test('unknown, repeated or tampered row choices reject without saving anything',async()=>{
 const p=await preview([fresh(7),fresh(8)]);
 for(const choices of [[{line:999,action:'SKIP'}],[{line:2,action:'DELETE'}],[{line:2,action:'APPLY'},{line:2,action:'SKIP'}],[{line:2,action:'APPLY',data:{nama:'Injected'}}]])assert.equal((await commit(p.data.batch_id,choices)).status,422);
 assert.equal(await models.siswa.count({where:{nisn:fresh(7).nisn}}),0);
});
test('selected stale conflict rolls back previously processed new rows',async()=>{
 const p=await preview([fresh(9),{nisn:pupil.nisn,nama:'Nama konflik kedua'}]);await pupil.update({email:'admin.berubah@uji.invalid'});const r=await commit(p.data.batch_id,[{line:3,action:'APPLY'}]);assert.equal(r.status,409);assert.equal(r.error.code,'IMPORT_STALE');assert.equal(await models.siswa.count({where:{nisn:fresh(9).nisn}}),0);
});
test('concurrent decisions for the same batch use one committed result',async()=>{
 const p=await preview([{nisn:pupil.nisn,nama:'Nama hasil satu transaksi'}]);const before=await models.audit.count({where:{jenis_tindakan:'IMPOR_PERBARUI_SISWA'}});const results=await Promise.all([commit(p.data.batch_id,[{line:2,action:'APPLY'}]),commit(p.data.batch_id,[{line:2,action:'SKIP'}])]);assert.ok(results.every(r=>r.status===200));assert.deepEqual(results[0].data,results[1].data);const audits=await models.audit.count({where:{jenis_tindakan:'IMPOR_PERBARUI_SISWA'}});assert.equal(audits-before,results[0].data.updated);
});
