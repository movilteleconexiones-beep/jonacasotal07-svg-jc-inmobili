import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
test('G203 exact applied SQL snapshot matches production ledger provenance',()=>{
 const sql=readFileSync(new URL('../docs/ops/snapshots/applied-original-20261129082708-g203_checkout_pause_and_admin_reason_five.sql',import.meta.url),'utf8');
 assert.equal(sql.length,5209);
 assert.equal(createHash('md5').update(sql).digest('hex'),'41fb00c7a322497756e7ef682645a939');
 assert.match(sql,/production_enabled AND activation_mode='VERIFIED_PAYMENT'/);
 assert.match(sql,/Unexpected baseline/);
 assert.match(sql,/Candidate hash mismatch/);
});
