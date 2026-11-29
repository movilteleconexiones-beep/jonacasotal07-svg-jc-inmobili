import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const expected=[
  [
    "20261110062359",
    "privacy_policy_document_receipts_guard",
    1227,
    "5ddc671d4f2921e7674c99dd9c2fdcfc"
  ],
  [
    "20261113024259",
    "g08_prod_16_scoped_fk_ownership_guard_atomic_20261112",
    13059,
    "7e579e24ff3eacbae52477dd8c951a14"
  ],
  [
    "20261113201924",
    "g10_platform_members_safe_admin_20261113",
    6338,
    "2a3bed392600329f42ccbc74e78da201"
  ],
  [
    "20261124054538",
    "g07_private_approvals_and_immutable_consignments_20261124",
    18638,
    "cfffa327f3f677e154aeca979397105d"
  ],
  [
    "20261124054553",
    "g07_approved_public_crm_receipt_guard_20261124",
    4757,
    "1798df2ad2f2298186e19b1767fcb66b"
  ],
  [
    "20261129082708",
    "g203_checkout_pause_and_admin_reason_five",
    5209,
    "41fb00c7a322497756e7ef682645a939"
  ]
];
expected.push(...[["20261129091943","g203_checked_rectification_phase1",4981,"b5e094cb2bb120c87625af0c3637a303"],["20261129093048","g203_checked_rectification_phase2",2405,"f81d1c44a4b28ad59e9e6a4d788e254a"]]);
for(const [version,name,length,md5] of expected) {
 test('exact applied production SQL '+version,()=>{
 const sql=readFileSync(new URL('../docs/ops/snapshots/applied-original-'+version+'-'+name+'.sql',import.meta.url),'utf8');
 assert.equal(sql.length,length);
 assert.equal(createHash('md5').update(sql).digest('hex'),md5);
 });
}
