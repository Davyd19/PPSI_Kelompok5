import {test} from 'node:test';
import assert from 'node:assert/strict';
import {masterTabs,managementRoles,accountScope} from './admin-account-groups.js';
test('master tabs separate each web role and scope teacher accounts without virtual API resources',()=>{
 assert.deepEqual(masterTabs.slice(-3).map(([key])=>key),['admin','kesiswaan','kepala_sekolah']);
 for(const [tab,role] of Object.entries(managementRoles))assert.deepEqual(accountScope('master',tab),{resource:'guru',query:'&primary_role='+role});
 assert.deepEqual(accountScope('master','guru'),{resource:'guru',query:'&group=teaching'});
 assert.deepEqual(accountScope('peran','guru'),{resource:'guru',query:'&group=teaching'});
 assert.deepEqual(accountScope('master','siswa'),{resource:'siswa',query:''});
});
