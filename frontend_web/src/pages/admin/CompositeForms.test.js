import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

let server, BadgeForm;
before(async () => {
  server = await createServer({ configLoader: 'runner',  server: { middlewareMode: true, hmr: false }, appType: 'custom' });
  ({ BadgeForm } = await server.ssrLoadModule('/src/pages/admin/CompositeForms.jsx'));
});
after(async () => { await server?.close(); });

test('badge icon choices and navigation never act as submit buttons', () => {
  const html = renderToStaticMarkup(createElement(BadgeForm, {
    catalog: { icons: ['medal', 'star', 'trophy'], sources: [] },
    semesters: [], onSaved() {}, onClose() {},
  }));
  const buttons = [...html.matchAll(/<button\b[^>]*>/g)].map(match => match[0]);
  const icons = buttons.filter(button => button.includes('aria-label="Ikon '));
  assert.equal(icons.length, 3);
  for (const button of buttons) assert.match(button, /type="button"/);
  assert.doesNotMatch(html, /type="submit"/);
  assert.match(html, />Lanjut<\/button>/);
  assert.doesNotMatch(html, /<small>(medal|star|trophy)<\/small>/);
  assert.match(html, /Ikon hanya untuk tampilan/);
});
