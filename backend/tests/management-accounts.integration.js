const {test,before,after}=require('node:test');const assert=require('node:assert/strict');const {models,sequelize}=require('../src/models');let server,base,token,roles;
async function api(route,body,method=body?'POST':'GET'){const r=await fetch(base+route,{method,headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});return{status:r.status,...await r.json()};}
before(async()=>{assert.match(process.env.DB_NAME||'',/^sim_admin_.*_qa$/);server=require('../src/app').listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));base='http://127.0.0.1:'+server.address().port+'/api/v1';const r=await api('/auth/login',{identitas_akun:'contoh.admin',kata_sandi:['Contoh','123!'].join(''),platform:'web'});assert.equal(r.status,200);token=r.data.access_token;roles=Object.fromEntries((await models.peran.findAll()).map(r=>[r.kode,r.id]));});
after(async()=>{if(server)await new Promise(r=>server.close(r));await sequelize.close();});
test('lists isolate all three web roles and teaching accounts including inactive accounts',async()=>{
 for(const role of ['ADMIN','KESISWAAN','KEPALA_SEKOLAH']){const r=await api('/admin/guru?primary_role='+role);assert.equal(r.status,200);assert.ok(r.data.length>0);assert.ok(r.data.every(x=>x.id_peran_utama===roles[role]));const detail=await api('/admin/guru/'+r.data[0].id+'/workspace');assert.equal(detail.data.row.peran_utama.kode,role);}
 const teachers=await api('/admin/guru?group=teaching');assert.equal(teachers.status,200);assert.ok(teachers.data.every(x=>[roles.GURU,roles.GURU_BK].includes(x.id_peran_utama)));
 assert.equal((await api('/admin/guru?primary_role=INVALID')).status,422);assert.equal((await api('/admin/guru?primary_role=ADMIN&group=teaching')).status,422);
 const admin=await models.guru.findOne({where:{identitas_login:'contoh.admin'}});assert.equal((await api('/admin/guru/'+admin.id,{status_akun:'NONAKTIF'},'PATCH')).status,409);
});
test('management accounts can be created, edited, reset, deactivated and reopened via existing account API',async()=>{
 for(const role of ['ADMIN','KESISWAAN','KEPALA_SEKOLAH']){
  const identity='qa.manajemen.'+role.toLowerCase();let r=await api('/admin/guru',{nama:'Pengelola QA '+role,id_peran_utama:roles[role],identitas_login:identity,kata_sandi:'UjiSekolah123!',status_akun:'AKTIF'});assert.equal(r.status,201,JSON.stringify(r));const id=r.data.id;
  assert.equal((await api('/admin/guru/'+id,{telepon:'081234567899'},'PATCH')).status,200);
  assert.equal((await api('/admin/accounts/guru/'+id+'/reset-password',{kata_sandi:'BaruSekolah123!'})).status,200);
  assert.equal((await api('/admin/guru/'+id,{status_akun:'NONAKTIF'},'PATCH')).status,200);
  r=await api('/admin/guru?primary_role='+role+'&status_akun=NONAKTIF&q='+identity);assert.equal(r.data.length,1);assert.equal(r.data[0].id,id);
  assert.equal((await api('/admin/guru/'+id,{status_akun:'AKTIF'},'PATCH')).status,200);
 }
});
