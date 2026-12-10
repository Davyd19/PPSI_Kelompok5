const { Readable } = require('node:stream');
const { createInflateRaw } = require('node:zlib');
const formats = require('./account-import-format');

const LIMITS = Object.freeze({ input: 5 * 1024 * 1024, expanded: 25 * 1024 * 1024, entry: 10 * 1024 * 1024, entries: 256 });
const invalid = () => new Error('File Excel tidak valid atau melampaui batas pemrosesan.');
const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let bit = 0; bit < 8; bit++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function extraFields(buffer) {
  for (let i = 0; i < buffer.length;) {
    if (i + 4 > buffer.length) throw invalid();
    const type = buffer.readUInt16LE(i), size = buffer.readUInt16LE(i + 2);
    if (type === 1 || i + 4 + size > buffer.length) throw invalid(); // ZIP64 is not accepted.
    i += 4 + size;
  }
}

// Validate both directory and local headers before any expansion. Nothing is extracted.
function directory(buffer, limits) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 22 || buffer.length > limits.input || buffer.readUInt32LE(0) !== 0x04034b50) throw invalid();
  let end = -1;
  for (let p = buffer.length - 22; p >= Math.max(0, buffer.length - 65557); p--) {
    if (buffer.readUInt32LE(p) === 0x06054b50 && p + 22 + buffer.readUInt16LE(p + 20) === buffer.length) { end = p; break; }
  }
  if (end < 0 || buffer.readUInt16LE(end + 4) || buffer.readUInt16LE(end + 6)) throw invalid();
  const count = buffer.readUInt16LE(end + 10), start = buffer.readUInt32LE(end + 16), size = buffer.readUInt32LE(end + 12);
  if (!count || count > limits.entries || count !== buffer.readUInt16LE(end + 8) || start + size !== end) throw invalid();
  const files = [], names = new Set();
  let p = start;
  for (let i = 0; i < count; i++) {
    if (p + 46 > end || buffer.readUInt32LE(p) !== 0x02014b50 || buffer.readUInt16LE(p + 34)) throw invalid();
    const flags = buffer.readUInt16LE(p + 8), method = buffer.readUInt16LE(p + 10), crc = buffer.readUInt32LE(p + 16);
    const compressed = buffer.readUInt32LE(p + 20), expanded = buffer.readUInt32LE(p + 24);
    const nameSize = buffer.readUInt16LE(p + 28), extraSize = buffer.readUInt16LE(p + 30), commentSize = buffer.readUInt16LE(p + 32);
    const offset = buffer.readUInt32LE(p + 42), next = p + 46 + nameSize + extraSize + commentSize;
    if (next > end || (flags & ~0x080e) || ![0, 8].includes(method) || compressed === 0xffffffff || expanded > limits.entry) throw invalid();
    const rawName = buffer.subarray(p + 46, p + 46 + nameSize), name = rawName.toString('utf8');
    const key = name.normalize('NFC');
    if (!name || !Buffer.from(name).equals(rawName) || names.has(key) || /[\\:\x00-\x1f\x7f]/.test(name) || name.startsWith('/') || name.replace(/\/$/, '').split('/').some(x => !x || x === '.' || x === '..')) throw invalid();
    names.add(key);
    const mode = (buffer.readUInt32LE(p + 38) >>> 16) & 0xf000;
    if (![0, 0x4000, 0x8000].includes(mode)) throw invalid();
    extraFields(buffer.subarray(p + 46 + nameSize, p + 46 + nameSize + extraSize));
    if (offset + 30 > start || buffer.readUInt32LE(offset) !== 0x04034b50 || buffer.readUInt16LE(offset + 6) !== flags || buffer.readUInt16LE(offset + 8) !== method) throw invalid();
    const localNameSize = buffer.readUInt16LE(offset + 26), localExtraSize = buffer.readUInt16LE(offset + 28);
    const data = offset + 30 + localNameSize + localExtraSize;
    if (data + compressed > start || localNameSize !== nameSize || !buffer.subarray(offset + 30, offset + 30 + localNameSize).equals(rawName)) throw invalid();
    extraFields(buffer.subarray(offset + 30 + localNameSize, data));
    for (const [relative, expected] of [[14, crc], [18, compressed], [22, expanded]]) {
      const value = buffer.readUInt32LE(offset + relative);
      if (value !== expected && (!(flags & 8) || value !== 0)) throw invalid();
    }
    let finish = data + compressed;
    if (flags & 8) {
      if (finish + 12 > start) throw invalid();
      if (buffer.readUInt32LE(finish) === 0x08074b50) finish += 4;
      if (finish + 12 > start || buffer.readUInt32LE(finish) !== crc || buffer.readUInt32LE(finish + 4) !== compressed || buffer.readUInt32LE(finish + 8) !== expanded) throw invalid();
      finish += 12;
    }
    files.push({ name, method, crc, compressed, expanded, offset, data, finish });
    p = next;
  }
  if (p !== end) throw invalid();
  const ordered = [...files].sort((a, b) => a.offset - b.offset);
  for (let i = 1; i < ordered.length; i++) if (ordered[i].offset < ordered[i - 1].finish) throw invalid();
  return files;
}

async function validateZip(buffer, overrides = {}) {
  const limits = { ...LIMITS, ...overrides }, files = directory(buffer, limits);
  let total = 0;
  for (const file of files) {
    const input = Readable.from([buffer.subarray(file.data, file.data + file.compressed)]);
    const inflate = file.method === 8 ? createInflateRaw({ chunkSize: 16384 }) : null;
    const output = inflate ? input.pipe(inflate) : input;
    let actual = 0, crc = 0xffffffff;
    try {
      for await (const chunk of output) {
        actual += chunk.length;
        total += chunk.length;
        if (actual > limits.entry || total > limits.expanded) throw invalid();
        for (const byte of chunk) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
      }
      if (actual !== file.expanded || ((crc ^ 0xffffffff) >>> 0) !== file.crc || (inflate && inflate.bytesWritten !== file.compressed)) throw invalid();
    } finally {
      output.destroy();
      input.destroy();
    }
  }
  return { entries: files.length, expanded: total };
}

async function parseWorkbook(buffer, kind = 'siswa') {
  const headers = formats[kind];
  if (!headers) throw invalid();
  await validateZip(buffer);
  const ExcelJS = require('exceljs');
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  if (workbook.worksheets.length !== 1) throw new Error('Gunakan satu sheet sesuai template.');
  const sheet = workbook.worksheets[0];
  if (sheet.rowCount > 1001 || sheet.columnCount > headers.length) throw new Error('Maksimal 1.000 baris dengan kolom sesuai template.');
  const names = sheet.getRow(1).values.slice(1).map(v => typeof v === 'string' ? v.trim() : '');
  const required = kind === 'siswa' ? 'nisn' : 'identitas_login';
  if (!names.length || names.some(h => !headers.includes(h)) || new Set(names).size !== names.length || !names.includes(required)) throw new Error('Header tidak sesuai template atau ada kolom berulang.');
  const rows = [];
  for (let n = 2; n <= sheet.rowCount; n++) {
    const cells = sheet.getRow(n);
    if (!cells.values.some(v => v != null && v !== '')) continue;
    const values = {}; let issue = null;
    for (let i = 0; i < names.length; i++) {
      const value = cells.getCell(i + 1).value;
      if (value != null && (typeof value === 'object' || String(value).length > 16000)) { issue = 'Formula, tautan, atau tipe/ukuran sel khusus tidak diperbolehkan.'; break; }
      values[names[i]] = value == null ? '' : String(value).trim();
    }
    rows.push({ line: n, values, issue });
  }
  if (!rows.length) throw new Error('File tidak berisi data.');
  return rows;
}
module.exports = { LIMITS, validateZip, parseWorkbook };
