import {test} from 'node:test';import assert from 'node:assert/strict';
import {chosenAction,summarizeImport,importDecisions} from './student-import-choices.js';
const rows=[{line:2,status:'NEW',allowed_actions:['APPLY','SKIP']},{line:3,status:'CONFLICT',allowed_actions:['APPLY','SKIP']},{line:4,status:'UPDATE',allowed_actions:['APPLY','SKIP']},{line:5,status:'SKIP',allowed_actions:[]}];
test('summary remains blocked until conflict is chosen and counts the actual selected rows',()=>{
 assert.deepEqual(summarizeImport(rows,{}),{created:1,updated:1,skipped:1,invalid:0,unresolved:1});
 const choices={2:'SKIP',3:'APPLY',4:'SKIP'};
 assert.deepEqual(summarizeImport(rows,choices),{created:0,updated:1,skipped:3,invalid:0,unresolved:0});
 assert.deepEqual(importDecisions(rows,choices),[{line:2,action:'SKIP'},{line:3,action:'APPLY'},{line:4,action:'SKIP'}]);
 assert.equal(chosenAction(rows[1],{}),'');
});
test('invalid rows remain blocked even if client choices attempt to skip them',()=>{
 const invalid=[{line:2,status:'ERROR',allowed_actions:[]}];
 assert.equal(summarizeImport(invalid,{2:'SKIP'}).invalid,1);
 assert.deepEqual(importDecisions(invalid,{2:'SKIP'}),[]);
});
test('choices from a different preview are ignored, and off-page choices remain included',()=>{
 const many=Array.from({length:41},(_,i)=>({line:i+2,status:'CONFLICT',allowed_actions:['APPLY','SKIP']}));
 const choices=Object.fromEntries(many.map(r=>[r.line,'SKIP']));choices[42]='APPLY';choices[999]='APPLY';
 assert.deepEqual(summarizeImport(many,choices),{created:0,updated:1,skipped:40,invalid:0,unresolved:0});
 assert.equal(importDecisions(many,choices).length,41);
});
