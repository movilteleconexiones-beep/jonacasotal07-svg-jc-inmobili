import { readFile, mkdir, lstat } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { createHash } from 'node:crypto';

const source = process.env.JCO_ARTIFACT_DIR;
const expected = process.env.JCO_ARTIFACT_SHA256;
if (!source || !/^[a-f0-9]{64}$/.test(expected ?? '')) {
  throw new Error('An approved accounting artifact and SHA-256 are required');
}
const files = ['index.html', 'panel.js', 'panel.css'];
const hash = createHash('sha256');
const buffers = [];
for (const name of files) {
  const path = join(resolve(source), name);
  const stat = await lstat(path);
  if (!stat.isFile() || stat.size > 2_000_000) throw new Error('Invalid artifact file: ' + name);
  const data = await readFile(path);
  hash.update(name + ':' + data.length + ':');
  hash.update(data);
  buffers.push(data);
}
if (hash.digest('hex') !== expected) throw new Error('Accounting artifact integrity check failed');
const text = buffers.map(b => b.toString('utf8')).join('\n');
if (process.env.JCO_DEPLOY_TARGET !== 'qa') throw new Error('Accounting integration is QA only until licensing is certified');
if (!text.includes('ncjcgunnldmzufeiydbz') || /cuitgyqrjibgwuniapmk|zjgstfgiirgjssnihaam|sb_secret_/i.test(text)) throw new Error('Unexpected project or secret');
const dest = resolve('dist/contable');
await mkdir(dest, { recursive: true });
const { writeFile } = await import('node:fs/promises');
for (let i = 0; i < files.length; i++) await writeFile(join(dest, files[i]), buffers[i]);
console.log('Verified QA accounting artifact installed in dist/contable');
