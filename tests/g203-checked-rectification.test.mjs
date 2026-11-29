import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
test('checked rectification sends original snapshot to server, handles PT409 and separates legacy cutover',()=>{
 const ui=readFileSync(new URL('../src/modules/finance/ActiveLeaseCorrection.tsx',import.meta.url),'utf8');
 const sql=readFileSync(new URL('../docs/ops/pending-sql/g203_checked_active_lease_rectification.sql',import.meta.url),'utf8');
 const cutover=readFileSync(new URL('../docs/ops/pending-sql/g203_disable_legacy_active_lease_rectification.sql',import.meta.url),'utf8');
 assert.match(ui,/expected_snapshot:\{updated_at:selectedLease.updated_at,monthly_rent:Number\(selectedLease.monthly_rent\)/);
 assert.match(ui,/freshLease.updated_at!==selectedLease.updated_at/);
 assert.match(ui,/saveError.code==='PT409'/);
 assert.ok(sql.indexOf('FOR UPDATE')<sql.indexOf('IS DISTINCT FROM\n       ROW('));
 assert.ok(sql.indexOf('FOR UPDATE')<sql.indexOf('RETURN public.admin_rectify_active_lease('));
 assert.match(cutover,/REVOKE EXECUTE ON FUNCTION public.admin_rectify_active_lease\(uuid,uuid,numeric,date,text,uuid,text\)/);
});
