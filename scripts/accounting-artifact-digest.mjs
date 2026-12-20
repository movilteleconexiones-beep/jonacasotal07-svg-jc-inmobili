import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
const dir=process.argv[2];
if(!dir) throw new Error('Usage: node scripts/accounting-artifact-digest.mjs <artifact-dir>');
const hash=createHash('sha256');
for(const name of ['index.html','panel.js','panel.css']){
 const data=readFileSync(join(dir,name));
 hash.update(name+':'+data.length+':');
 hash.update(data);
}
console.log(hash.digest('hex'));
