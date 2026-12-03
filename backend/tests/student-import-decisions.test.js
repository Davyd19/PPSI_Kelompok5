const {test}=require('node:test');const assert=require('node:assert/strict');
const {allowedActions,resolveDecisions}=require('../src/utils/student-import-decisions');
test('valid rows preserve old defaults; conflict needs an explicit per-row choice',()=>{
 const rows=[{line:2,status:'NEW'},{line:3,status:'UPDATE'},{line:4,status:'SKIP'}];
 assert.deepEqual(resolveDecisions(rows).map(r=>r.decision),['APPLY','APPLY','SKIP']);
 assert.deepEqual(allowedActions({status:'CONFLICT'}),['APPLY','SKIP']);
 assert.throws(()=>resolveDecisions([{line:2,status:'CONFLICT'}]),/Pilih tindakan/);
 assert.equal(resolveDecisions([{line:2,status:'CONFLICT'}],[{line:2,action:'SKIP'}])[0].decision,'SKIP');
});
test('invalid rows cannot be skipped or overwritten, and malformed choices cannot bypass validation',()=>{
 assert.deepEqual(allowedActions({status:'ERROR'}),[]);
 assert.throws(()=>resolveDecisions([{line:2,status:'ERROR'}],[{line:2,action:'SKIP'}]));
 const rows=[{line:2,status:'NEW'},{line:3,status:'UPDATE'}];
 for(const choices of [null,{},[{line:9,action:'SKIP'}],[{line:'2',action:'SKIP'}],[{line:2,action:'DELETE'}],[{line:2,action:'SKIP'},{line:2,action:'APPLY'}],[{line:2,action:'APPLY',data:{nama:'tampered'}}]])assert.throws(()=>resolveDecisions(rows,choices));
});
