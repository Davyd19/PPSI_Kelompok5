'use strict';
const {assertEnvironment,ensureOffline,connection,backup,truncate,run,sequelize,database,path}=require('./demo-utils');
async function main(){
 assertEnvironment();const arg=process.argv.find(v=>v.startsWith('--database='));
 if(!arg||arg.slice(11)!==database.database)throw Error('Wajib --database='+database.database+' yang sama persis dengan DB_NAME.');
 await ensureOffline();const c=await connection();let acquired=false,folder;
 try{
  const [[lock]]=await c.query('SELECT GET_LOCK(?,0) AS acquired',[database.database+':demo-seed']);if(lock.acquired!==1)throw Error('Proses demo lain sedang berjalan.');acquired=true;
  folder=await backup();
  await run(process.execPath,['node_modules/sequelize-cli/lib/sequelize','db:migrate']);
  await truncate(c);
  await require('./seed-demo').seed();
  console.log('Reset dan pengisian demo selesai. Cadangan: '+folder);
 }catch(e){if(folder)console.error('Cadangan pemulihan: '+folder);throw e;}
 finally{if(acquired)await c.query('SELECT RELEASE_LOCK(?)',[database.database+':demo-seed']);await c.end();await sequelize.close();}
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
