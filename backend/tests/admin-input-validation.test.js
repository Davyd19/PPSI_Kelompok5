const { test } = require('node:test');
const assert = require('node:assert/strict');
const { clean, validate } = require('../src/validators/admin.validation');

test('kapasitas ekskul menolak angka negatif, nol, pecahan, dan melewati batas', async () => {
  for (const value of [-5, 0, 1001]) {
    const data = clean('periode_ekskul', { kapasitas: value }, false);
    await assert.rejects(validate('periode_ekskul', data, null), error =>
      error.status === 422 && /Kapasitas/.test(error.message));
  }
  assert.throws(() => clean('periode_ekskul', { kapasitas: 1.5 }, false),
    error => error.status === 422);
  await assert.doesNotReject(validate('periode_ekskul', { kapasitas: 1 }, null));
  await assert.doesNotReject(validate('periode_ekskul', { kapasitas: null }, null));
});
