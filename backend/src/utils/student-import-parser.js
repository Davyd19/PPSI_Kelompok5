const { fork } = require('node:child_process');
const path = require('node:path');
const fail = require('./api-error');
const { LIMITS } = require('./xlsx-input');

function createParser({ forkProcess = fork, timeoutMs = 15000 } = {}) {
  let busy = false;
  return function parse(buffer, { signal, kind = 'siswa' } = {}) {
    if (!Buffer.isBuffer(buffer) || !buffer.length || buffer.length > LIMITS.input) return Promise.reject(fail(422, 'IMPORT_INVALID', 'File .xlsx maksimal 5 MB.'));
    if (signal?.aborted) return Promise.reject(fail(422, 'IMPORT_INVALID', 'Pemrosesan impor dibatalkan.'));
    if (busy) return Promise.reject(fail(429, 'IMPORT_BUSY', 'Parser impor sedang digunakan. Coba lagi setelah proses selesai.'));
    busy = true;
    return new Promise((resolve, reject) => {
      let child, timer, settled = false, parsedRows, parserError;
      const finish = (error, rows) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal?.removeEventListener('abort', abort);
        if (error) reject(error); else resolve(rows);
      };
      const invalid = () => fail(422, 'IMPORT_INVALID', 'File Excel tidak valid atau melampaui batas pemrosesan.');
      const abort = () => { child?.kill(); finish(invalid()); };
      try {
        child = forkProcess(path.join(__dirname, 'student-import-worker.js'), [], {
          execArgv: ['--max-old-space-size=128'], serialization: 'advanced',
          env: { NODE_ENV: 'production', ...(process.platform === 'win32' ? { SystemRoot: process.env.SystemRoot || 'C:\\Windows' } : {}) },
          stdio: ['ignore', 'ignore', 'ignore', 'ipc'], windowsHide: true,
        });
        child.once('exit', () => { busy = false; finish(parsedRows ? null : parserError || invalid(), parsedRows); });
        child.once('error', () => { child.kill(); if (!child.pid) busy = false; finish(fail(503, 'IMPORT_UNAVAILABLE', 'Parser impor belum tersedia.')); });
        child.once('message', message => {
          // Only a bounded standalone worker can produce this message; never relay raw parser errors.
          if (Array.isArray(message?.rows) && message.rows.length > 0 && message.rows.length <= 1000) parsedRows = message.rows;
          else parserError = invalid();
          child.kill();
        });
        signal?.addEventListener('abort', abort, { once: true });
        timer = setTimeout(abort, timeoutMs);
        child.send({buffer,kind}, error => { if (error) abort(); });
      } catch {
        child?.kill(); busy = false;
        finish(fail(503, 'IMPORT_UNAVAILABLE', 'Parser impor belum tersedia.'));
      }
    });
  };
}
module.exports = { createParser, parse: createParser() };
