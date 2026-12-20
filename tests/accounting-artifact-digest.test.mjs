import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const digest=fileURLToPath(new URL('../scripts/accounting-artifact-digest.mjs',import.meta.url));
const install=fileURLToPath(new URL('../scripts/install-accounting-artifact.mjs',import.meta.url));
test('digest interoperates with installer and detects mutation',()=>{
 const cwd=mkdtempSync(join(tmpdir(),'jco-digest-'));
 try{
 for(const [name,data] of Object.entries({'index.html':'<html>QA</html>','panel.js':'ncjcgunnldmzufeiydbz','panel.css':'body{}'}))writeFileSync(join(cwd,name),data);
 const run=()=>spawnSync(process.execPath,[digest,cwd],{encoding:'utf8'});
 const a=run();assert.equal(a.status,0,a.stderr);assert.match(a.stdout.trim(),/^[a-f0-9]{64}$/);assert.equal(run().stdout,a.stdout);
 const env={...process.env,JCO_ARTIFACT_DIR:cwd,JCO_ARTIFACT_SHA256:a.stdout.trim(),JCO_DEPLOY_TARGET:'qa'};
 const deploy=()=>spawnSync(process.execPath,[install],{cwd,env,encoding:'utf8'});
 assert.equal(deploy().status,0);
 writeFileSync(join(cwd,'panel.css'),'body{color:red}');
 assert.notEqual(run().stdout,a.stdout);assert.notEqual(deploy().status,0);
 rmSync(join(cwd,'panel.css'));assert.notEqual(run().status,0);
 }finally{rmSync(cwd,{recursive:true,force:true});}
});
