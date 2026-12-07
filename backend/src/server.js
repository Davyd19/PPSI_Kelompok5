const app = require('./app');
const { port, host, assertServerEnvironment } = require('./config/env');
assertServerEnvironment();
const server = app.listen(port, host, () => console.log(`SIM Kesiswaan API berjalan di http://${host}:${port}/api/v1`));
server.keepAliveTimeout = 65000;
server.headersTimeout = 66000;
server.on('error', () => { console.error('Server gagal dijalankan. Periksa port dan alamat host.'); process.exitCode = 1; });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(() => process.exit(0)));

const { reconcile } = require('./services/badges');
let running = false;
async function recalculateBadges() {
  if (running) return;
  running = true;
  try { await reconcile(); }
  catch (error) { console.error('Penghitungan badge gagal.',error.original?.code || error.name); }
  finally { running = false; }
}
server.on('listening', recalculateBadges);
setInterval(recalculateBadges, 300000).unref();

let finishingZuhur=false;
async function finalizeZuhur(){if(finishingZuhur)return;finishingZuhur=true;try{await require('./utils/zuhur-attendance').reconcile();}catch(e){console.error('Finalisasi Zuhur gagal. Jalankan migrasi dan periksa database.',e.original?.code||e.name);}finally{finishingZuhur=false;}}
server.on('listening',finalizeZuhur);
setInterval(finalizeZuhur,10000).unref();
