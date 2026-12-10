import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
let server, table, actions;
before(async () => {
  server = await createServer({ configLoader: 'runner',  server: { middlewareMode: true }, appType: 'custom' });
  table = await server.ssrLoadModule('/src/components/TableUi.jsx');
  actions = await server.ssrLoadModule('/src/components/ManagementUi.jsx');
});
after(async () => { await server?.close(); });
test('action appearance is explicit even when the user-facing label changes', () => {
  const markup = renderToStaticMarkup(h(actions.RowActions, null,
    h(actions.RowAction, { action: 'delete', label: 'Hilangkan data', disabled: true }),
    h(actions.RowAction, { action: 'review', label: 'Periksa laporan' })));
  assert.match(markup, /aria-label="Hilangkan data"/);
  assert.match(markup, /data-tone="danger"/);
  assert.match(markup, /disabled=""/);
  assert.match(markup, /mg-row-process/);
  assert.match(markup, /<span>Periksa laporan<\/span>/);
  assert.doesNotMatch(markup, /<span>Hilangkan data<\/span>/);
});
test('status filter uses pressed buttons and does not invent counts or tab panels', () => {
  const markup = renderToStaticMarkup(h(table.StatusTabs, {label:'Status laporan',value:'MENUNGGU',
    options:[['','Semua laporan'],['MENUNGGU','Menunggu verifikasi']], onChange:()=>{} }));
  assert.match(markup, /aria-label="Status laporan"/);
  assert.match(markup, /aria-pressed="true">Menunggu verifikasi/);
  assert.match(markup, /aria-pressed="false">Semua laporan/);
  assert.doesNotMatch(markup, /role="tab/);
});
test('table region is focusable and name links keep text identifiers intact', () => {
  const markup = renderToStaticMarkup(h(table.TableFrame, {label:'Daftar siswa'},
    h('table', null, h('tbody',null,h('tr',null,h('td',null,
      h(table.TableIdentity,{title:'Siswa dengan nama panjang',subtitle:'0012345678',onOpen:()=>{}})))))));
  assert.match(markup, /tabindex="0" role="region" aria-label="Daftar siswa"/);
  assert.match(markup, /0012345678/);
  assert.match(markup, /type="button"/);
  assert.doesNotMatch(markup, /avatar/);
});
