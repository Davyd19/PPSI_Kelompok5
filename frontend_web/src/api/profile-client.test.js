import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
let server, client;
const realFetch=globalThis.fetch, realWindow=globalThis.window;
before(async()=>{server=await createServer({ configLoader: 'runner', server:{middlewareMode:true,hmr:false},appType:'custom'});client=await server.ssrLoadModule('/src/api/client.js');});
after(async()=>{globalThis.fetch=realFetch;globalThis.window=realWindow;await server?.close();});
test('old in-flight 401 cannot expire a replacement password session',async()=>{
 let resolve,expired=0;globalThis.window={dispatchEvent(){expired++;}};
 globalThis.fetch=()=>new Promise(r=>resolve=r);client.setAccessToken('old-access');const pending=client.apiRequest('/auth/profile');client.setAccessToken('new-access');resolve(new Response(JSON.stringify({error:{message:'Sesi lama'}}),{status:401}));await assert.rejects(pending,/Sesi lama/);assert.equal(expired,0);
 globalThis.fetch=async()=>new Response(JSON.stringify({error:{message:'Sesi baru ditolak'}}),{status:401});await assert.rejects(client.apiRequest('/auth/profile'));assert.equal(expired,1);
});
test('Excel upload is raw, authenticated and not replayed; template keeps binary response',async()=>{
 const calls=[];client.setAccessToken('current');globalThis.fetch=async(url,options)=>{calls.push({url,options});return new Response(new Blob(['xlsx']),{headers:{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}});};
 const template=await client.apiRequest('/admin/student-import/template',{responseType:'blob'});assert.ok(template instanceof Blob);const body=new Blob(['workbook']);globalThis.fetch=async(url,options)=>{calls.push({url,options});return new Response(JSON.stringify({data:{valid:true}}));};
 await client.apiRequest('/admin/student-import/preview?mode=ADD',{method:'POST',body,headers:{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}});assert.equal(calls.length,2);assert.equal(calls[1].options.body,body);assert.equal(calls[1].options.headers.Authorization,'Bearer current');
});
