const { test } = require('node:test');
const assert = require('node:assert/strict');
const ExcelJS = require('exceljs');
const { parseWorkbook } = require('../src/utils/xlsx-input');

async function workbook(headers, values) {
  const book = new ExcelJS.Workbook(), sheet = book.addWorksheet('Data');
  sheet.addRow(headers); sheet.addRow(values);
  return Buffer.from(await book.xlsx.writeBuffer());
}
test('Guru and Orang Tua templates keep identifiers as text and reject formulas', async () => {
  const parent = await workbook(['identitas_login','nama','nisn_anak'], ['wali.1','Ibu Ani','0012345678']);
  const rows = await parseWorkbook(parent, 'orang_tua');
  assert.equal(rows[0].values.nisn_anak, '0012345678');
  const teacher = await workbook(['identitas_login','nama','identitas_pegawai'], ['guru.1','Bapak Hasan','00021']);
  assert.equal((await parseWorkbook(teacher, 'guru'))[0].values.identitas_pegawai, '00021');
  const formula = new ExcelJS.Workbook(), sheet = formula.addWorksheet('Data');
  sheet.addRow(['identitas_login','nama']);sheet.addRow(['guru.2',{formula:'1+1',result:2}]);
  assert.match((await parseWorkbook(Buffer.from(await formula.xlsx.writeBuffer()),'guru'))[0].issue,/Formula/);
});
