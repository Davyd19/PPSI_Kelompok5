const { test } = require('node:test');
const assert = require('node:assert/strict');
const { schedule, state, ROTATE_SECONDS, step, stepEnd, rotatingToken, acceptedStep } = require('../src/utils/qr-window');
const now = new Date('2026-11-26T00:00:00Z');
const body = {qr_aktif_mulai:'2026-11-26T07:00:00+07:00',qr_aktif_sampai:'2026-11-26T08:00:00+07:00'};
test('QR window: inclusive start, exclusive end; scheduled and closed reject', () => {
 const w = schedule(body, '2026-11-26', now), row = {...w,status:'AKTIF'};
 assert.equal(state(row,new Date(now-1)), 'TERJADWAL');
 assert.equal(state(row,now),'AKTIF');
 assert.equal(state(row,w.token_kedaluwarsa),'BERAKHIR');
 assert.equal(state({...row,status:'DITUTUP'},now),'BERAKHIR');
});
test('invalid/cross-day/missing-zone/reversed/expired windows reject', () => {
 for (const change of [{qr_aktif_sampai:'2026-11-27T08:00:00+07:00'}, {qr_aktif_mulai:'2026-11-26T09:00:00+07:00'}, {qr_aktif_mulai:'2026-11-26T07:00:00'}, {qr_aktif_sampai:null}]) assert.throws(()=>schedule({...body,...change},'2026-11-26',now));
 assert.throws(()=>schedule(body,'2026-11-26',new Date('2026-11-26T01:00:00Z')));
});
test('rotating QR changes every 20 seconds and accepts only current or previous period', () => {
 const secret = 'x'.repeat(40), session = {id:7,tanggal:'2026-11-26',jenis_sesi:'PAGI'};
 assert.equal(ROTATE_SECONDS, 20);
 const t0 = new Date('2026-11-26T00:00:00Z'), n = step(t0);
 assert.equal(step(new Date(t0.getTime() + 19999)), n, 'same code within 20 s');
 assert.equal(step(new Date(t0.getTime() + 20000)), n + 1, 'new code after 20 s');
 assert.equal(stepEnd(n).getTime(), t0.getTime() + 20000);
 const a = rotatingToken(secret, session, n), b = rotatingToken(secret, session, n + 1);
 assert.notEqual(a, b);
 assert.match(a, /^[A-Za-z0-9_-]{43}$/);
 assert.notEqual(rotatingToken(secret, {...session,id:8}, n), a, 'bound to session');
 assert.ok(acceptedStep(n, t0));
 assert.ok(acceptedStep(n, new Date(t0.getTime() + 25000)), 'previous period tolerated');
 assert.ok(!acceptedStep(n, new Date(t0.getTime() + 40000)), 'two periods old rejected');
 assert.ok(!acceptedStep(n + 1, t0), 'future period rejected');
 assert.ok(!acceptedStep(1.5, t0) && !acceptedStep(NaN, t0));
});
test('legacy durations adapt without crossing WIB midnight', () => {
 const w=schedule({berlaku_menit:15},'2026-11-26',new Date('2026-11-26T16:55:00Z'));
 assert.equal(w.token_kedaluwarsa.toISOString(),'2026-11-26T16:59:59.999Z');
 assert.throws(()=>schedule({berlaku_menit:0},'2026-11-26',now));
});
