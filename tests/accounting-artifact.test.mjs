import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const script=fileURLToPath(new URL('../scripts/install-accounting-artifact.mjs',import.meta.url));
for(const scenario of ['valid','bad-hash','production','wrong-project','secret','missing-file']){
 test(scenario,()=>{
 const cwd=mkdtempSync(join(tmpdir(),'jco-artifact-'));
 try{
 const source=join(cwd,'artifact');mkdirSync(source);
 const files={'index.html':'<html>QA</html>','panel.js':scenario==='wrong-project'?'cuitgyqrjibgwuniapmk':scenario==='secret'?'ncjcgunnldmzufeiydbz sb_secret_example':'ncjcgunnldmzufeiydbz','panel.css':'body{}'};
 const hash=createHash('sha256');
 for(const [name,data] of Object.entries(files)){const b=Buffer.from(data);hash.update(name+':'+b.length+':');hash.update(b);if(!(scenario==='missing-file'&&name==='panel.css'))writeFileSync(join(source,name),b);}
 const digest=hash.digest('hex');
 const r=spawnSync(process.execPath,[script],{cwd,encoding:'utf8',env:{...process.env,JCO_ARTIFACT_DIR:source,JCO_ARTIFACT_SHA256:scenario==='bad-hash'?'0'.repeat(64):digest,JCO_DEPLOY_TARGET:scenario==='production'?'production':'qa'}});
 if(scenario==='valid'){assert.equal(r.status,0,r.stderr);for(const [name,data] of Object.entries(files))assert.equal(readFileSync(join(cwd,'dist','contable',name),'utf8'),data);}
 else assert.notEqual(r.status,0);
 }finally{rmSync(cwd,{recursive:true,force:true});}
 });
}
