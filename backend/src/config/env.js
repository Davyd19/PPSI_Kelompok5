const path = require('node:path');
// Tests use explicit dummy/QA configuration, never a developer's local credentials.
if (process.env.NODE_ENV !== 'test') require('dotenv').config({ path: path.resolve(__dirname, '../../.env'), quiet: true });
function port(value, name) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1 || number > 65535) throw new Error(`${name} harus berupa port 1–65535.`);
  return number;
}
const nodeEnv = process.env.NODE_ENV || 'development';
if (!['development', 'test', 'production'].includes(nodeEnv)) throw new Error('NODE_ENV tidak valid.');
const origins = (process.env.CORS_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173').split(',').map(s => s.trim()).filter(Boolean);
for (const origin of origins) {
  let parsed;
  try { parsed = new URL(origin); } catch { throw new Error('CORS_ORIGINS harus berisi origin HTTP/HTTPS.'); }
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.origin !== origin) throw new Error('CORS_ORIGINS harus berisi origin tanpa path.');
}
function assertServerEnvironment() {
  if (nodeEnv !== 'production') return;
  if (!process.env.AUTH_SECRET || process.env.AUTH_SECRET.length < 32) throw new Error('AUTH_SECRET produksi wajib diisi minimal 32 karakter.');
  if (!['127.0.0.1', '::1', 'localhost'].includes(process.env.HOST)) throw new Error('Backend produksi harus mendengarkan di loopback.');
  if (!['127.0.0.1', '::1', 'localhost'].includes(process.env.DB_HOST)) throw new Error('MySQL produksi harus lokal pada EC2.');
  if (!process.env.DB_PASSWORD || !process.env.DB_USER || process.env.DB_USER === 'root') throw new Error('Gunakan akun MySQL aplikasi dengan kata sandi, bukan root.');
  if (!process.env.CORS_ORIGINS || !origins.every(origin => origin.startsWith('https://'))) throw new Error('CORS_ORIGINS produksi harus berisi origin HTTPS publik.');
}
module.exports = {
  nodeEnv, port: port(process.env.PORT || 3000, 'PORT'), host: process.env.HOST || '0.0.0.0', origins,
  database: { host: process.env.DB_HOST || '127.0.0.1', port: port(process.env.DB_PORT || 3306, 'DB_PORT'),
    database: process.env.DB_NAME || 'sim_kesiswaan_dev', username: process.env.DB_USER || 'sim_kesiswaan', password: process.env.DB_PASSWORD || '' },
  assertServerEnvironment,
};
