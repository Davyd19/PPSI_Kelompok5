import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { relatedDestination } from './admin-detail.js';
let server, DataTable;
before(async () => {
  server = await createServer({ configLoader: 'runner', server: {middlewareMode: true, hmr: false}, appType: 'custom'});
  ({DataTable} = await server.ssrLoadModule('/src/pages/admin/AdminPage.jsx'));
});
after(async () => { await server?.close(); });
test('Admin table exposes one visible Detail action without edit/delete shortcuts', () => {
  for (const [resource, row] of [
    ['siswa', {id:1, nama:'Siswa QA', nisn:'1234567890', status_siswa:'AKTIF',status_akun:'AKTIF'}],
    ['wali', {id:2, guru:{id:3,nama:'Guru QA'}, kelas:{id:4,nama:'X A'},tanggal_mulai:'2026-07-01'}],
    ['level', {id:5,nama:'Level QA',sumber_data:'PRESENSI_SEKOLAH',target:5}],
  ]) {
    const html=renderToStaticMarkup(createElement(DataTable,{resource,rows:[row],onOpen(){}}));
    assert.equal((html.match(/>Detail<\/button>/g)||[]).length,1);
    assert.doesNotMatch(html,/aria-label="(?:Ubah|Hapus|Ganti|Akhiri|Lihat detail)"/);
    assert.match(html,/class="sim-table-identity/);
  }
});
test('Relation fallback opens an existing owner workspace, not an editor', () => {
  assert.deepEqual(relatedDestination('hubungan',{id_siswa:8}),{resource:'siswa',id:8,view:'hubungan'});
  assert.deepEqual(relatedDestination('pembina',{id_guru:3}),{resource:'guru',id:3,view:'pembina'});
  assert.deepEqual(relatedDestination('level',{id_versi_aturan_badge:4}),{resource:'versi_badge',id:4,view:'level'});
  assert.equal(relatedDestination('hubungan',{}),null);
});

test('management accounts show their own status and role without teaching assignment columns',()=>{
 const html=renderToStaticMarkup(createElement(DataTable,{resource:'guru',managementAccount:true,rows:[{id:10,nama:'Admin QA',identitas_login:'qa.admin',peran_utama:{nama:'Admin'},status_akun:'AKTIF'}],onOpen(){}}));
 assert.match(html,/Admin QA/);assert.match(html,/qa.admin/);assert.match(html,/Peran utama/);assert.doesNotMatch(html,/Kelas binaan|Ekskul binaan/);assert.match(html,/>Detail<\/button>/);
});
