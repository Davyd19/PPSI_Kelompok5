import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
let server, Workspace;
before(async () => {
  server = await createServer({ configLoader: 'runner', server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' });
  Workspace = (await server.ssrLoadModule('/src/pages/admin/EkskulWorkspace.jsx')).default;

});
after(async () => { await server?.close(); });
const year = { id: 1, nama: '2026/2027', tanggal_mulai: '2026-07-01', tanggal_selesai: '2027-06-30', aktif: true };
const defaults = { data: { row: { id: 1, nama: 'Pramuka', status: 'AKTIF' }, periods: [] }, years: [year], year: 1,
  metadata: {}, catalog: {}, registerGuard: { current: null }, components: {}, onReload() {}, onYear() {}, onBack() {}, onView() {} };
test('club workspace has four contextual sections and explicit preparation for a missing year', () => {
  const html = renderToStaticMarkup(h(Workspace, defaults));
  for (const label of ['Informasi', 'Pembina', 'Agenda Pertemuan', 'Anggota', 'Siapkan Tahun Ajaran']) assert.ok(html.includes(label));
  assert.match(html, /Periode belum tersedia/);
  assert.doesNotMatch(html, /Simpan Pertemuan|Buka Presensi|Tambah Anggota/);
});
test('a period from a different year is not used as a silent fallback', () => {
  const html = renderToStaticMarkup(h(Workspace, { ...defaults, data: { ...defaults.data, periods: [{ id: 2, id_tahun_ajaran: 2, kapasitas: 15 }] } }));
  assert.match(html, /Periode belum tersedia/); assert.doesNotMatch(html, /Ubah Pengaturan/);
});
test('existing period shows capacity and settings within the club detail', () => {
  const html = renderToStaticMarkup(h(Workspace, { ...defaults, data: { ...defaults.data, periods: [{ id: 2, id_tahun_ajaran: 1, kapasitas: 15, status_kegiatan: 'AKTIF', status_pendaftaran: 'DITUTUP' }] } }));
  assert.match(html, /Ubah Pengaturan/); assert.match(html, /<dd>15<\/dd>/); assert.doesNotMatch(html, /Siapkan Tahun Ajaran/);
});
