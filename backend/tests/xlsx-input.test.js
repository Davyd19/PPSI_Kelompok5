const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const ExcelJS = require('exceljs');
const { validateZip, parseWorkbook } = require('../src/utils/xlsx-input');
const { createParser } = require('../src/utils/student-import-parser');
async function workbook() {
  const book = new ExcelJS.Workbook(), sheet = book.addWorksheet('Siswa');
  sheet.addRow(['nisn', 'nama']); sheet.addRow(['0012345678', 'Siswa Dummy']);
  return Buffer.from(await book.xlsx.writeBuffer());
}
test('valid XLSX is checked then parsed in a standalone worker', async () => {
  const buffer = await workbook(), rows = await createParser()(buffer);
  assert.equal(rows.length, 1); assert.equal(rows[0].values.nisn, '0012345678');
  assert.equal(rows[0].values.nama, 'Siswa Dummy');
});
test('actual decompressed bytes and entry count are independently bounded', async () => {
  const buffer = await workbook();
  await assert.rejects(validateZip(buffer, { expanded: 128 }), /melampaui/);
  await assert.rejects(validateZip(buffer, { entry: 128 }), /melampaui/);
  await assert.rejects(validateZip(buffer, { entries: 1 }), /melampaui/);
});
test('a forged small declared size cannot bypass actual expansion accounting', async () => {
  const buffer = await workbook(), forged = Buffer.from(buffer);
  const central = forged.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
  const local = forged.readUInt32LE(central + 42);
  forged.writeUInt32LE(0, central + 24); forged.writeUInt32LE(0, local + 22);
  await assert.rejects(validateZip(forged), /melampaui/);
});
test('encryption, inconsistent names and malformed archives are rejected', async () => {
  const buffer = await workbook(), central = buffer.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
  const encrypted = Buffer.from(buffer); encrypted.writeUInt16LE(encrypted.readUInt16LE(central + 8) | 1, central + 8);
  await assert.rejects(validateZip(encrypted));
  const renamed = Buffer.from(buffer); renamed[central + 46] ^= 1;
  await assert.rejects(validateZip(renamed));
  await assert.rejects(parseWorkbook(Buffer.from('not xlsx')));
});
test('cell formulas stay invalid and more than 1000 rows cannot reach preview', async () => {
  const book = new ExcelJS.Workbook(), sheet = book.addWorksheet('Siswa');
  sheet.addRow(['nisn', 'nama']); sheet.addRow(['0012345678', { formula: '1+1' }]);
  assert.match((await parseWorkbook(Buffer.from(await book.xlsx.writeBuffer())))[0].issue, /Formula/);
  for (let i = 0; i < 1000; i++) sheet.addRow(['0012345678', 'Dummy']);
  await assert.rejects(parseWorkbook(Buffer.from(await book.xlsx.writeBuffer())), /1.000/);
});
function fakeWorker() {
  const child = new EventEmitter(); child.pid = 123; child.kills = 0;
  child.send = (_buffer, callback) => callback(null);
  child.kill = () => { child.kills++; };
  return child;
}
test('one worker slot stays occupied until actual exit, including cancellation', async () => {
  const child = fakeWorker(), controller = new AbortController();
  const parse = createParser({ forkProcess: () => child });
  const pending = parse(Buffer.from('dummy'), { signal: controller.signal });
  const rejection = assert.rejects(pending, e => e.code === 'IMPORT_INVALID');
  controller.abort(); await rejection;
  await assert.rejects(parse(Buffer.from('dummy')), e => e.status === 429);
  child.emit('exit', null); assert.equal(child.kills, 1);
});
test('deadline kills an unresponsive parser and errors contain no source data', async () => {
  const child = fakeWorker(), parse = createParser({ forkProcess: () => child, timeoutMs: 5 });
  await assert.rejects(parse(Buffer.from('private-dummy-marker')), e => e.code === 'IMPORT_INVALID' && !e.message.includes('private-dummy-marker'));
  assert.equal(child.kills, 1); child.emit('exit', null);
});
