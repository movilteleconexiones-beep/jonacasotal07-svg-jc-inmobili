import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const script=fileURLToPath(new URL('../scripts/fetch-accounting-artifact.mjs',import.meta.url));
const base={...process.env,JCO_DEPLOY_TARGET:'qa',JCO_ARTIFACT_READ_TOKEN:'test-only',JCO_ARTIFACT_REVISION:'a'.repeat(40),JCO_ARTIFACT_SHA256:'b'.repeat(64)};
for(const [name,override] of Object.entries({'production':{JCO_DEPLOY_TARGET:'production'},'missing credential':{JCO_ARTIFACT_READ_TOKEN:''},'mutable revision':{JCO_ARTIFACT_REVISION:'main'},'invalid digest':{JCO_ARTIFACT_SHA256:'invalid'}})){
 test(name,()=>{const r=spawnSync(process.execPath,[script],{env:{...base,...override},encoding:'utf8',timeout:5000});assert.equal(r.status,1);assert.match(r.stderr,/Approved QA revision, digest and read credential required/);});
}
