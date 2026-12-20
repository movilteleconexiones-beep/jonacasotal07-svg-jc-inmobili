import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const token=process.env.JCO_ARTIFACT_READ_TOKEN;
const digest=process.env.JCO_ARTIFACT_SHA256;
const revision=process.env.JCO_ARTIFACT_REVISION;
if(process.env.JCO_DEPLOY_TARGET!=='qa'||!token||!/^[a-f0-9]{40}$/.test(revision??'')||!/^[a-f0-9]{64}$/.test(digest??''))throw Error('Approved QA revision, digest and read credential required');
const dir=await mkdtemp(join(tmpdir(),'jco-accounting-'));
try{
 for(const name of ['index.html','panel.js','panel.css']){
  const url='https://api.github.com/repos/movilteleconexiones-beep/jco-contable/contents/qa-dist/'+name+'?ref='+revision;
  const res=await fetch(url,{headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github.raw+json','X-GitHub-Api-Version':'2022-11-28'},redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!res.ok)throw Error('Artifact fetch failed: '+name+' HTTP '+res.status);
  const reader=res.body.getReader();let total=0;const chunks=[];
  try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>2000000)throw Error('Artifact exceeds limit');chunks.push(Buffer.from(value));}}finally{await reader.cancel();}
  await writeFile(join(dir,name),Buffer.concat(chunks));
 }
 const env={...process.env,JCO_ARTIFACT_DIR:dir};delete env.JCO_ARTIFACT_READ_TOKEN;
 const result=spawnSync(process.execPath,[fileURLToPath(new URL('./install-accounting-artifact.mjs',import.meta.url))],{env,stdio:'inherit'});
 if(result.status!==0)throw Error('Artifact installation rejected');
}finally{await rm(dir,{recursive:true,force:true});}
