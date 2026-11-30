import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {privacyDraftPdf,privacyExternalSignaturePdf} from '../src/core/privacy-draft-pdf.ts';
import {renderPrivacyDraft,ownerPolicyFinalText} from '../src/core/privacy-policy-draft.ts';
const input={agency:'Inmobiliaria Demo JCO',responsible:'Compañía Ficticia S.A.S.',taxId:'000000000-0',address:'Guarne, Antioquia — ficticio',phone:'3000000000',email:'privacidad@example.com',area:'Administración',services:'Venta y arrendamiento',retention:'Según finalidad y obligaciones',country:'CO'};
test('actual multipage PDF parses and preserves draft content including Spanish accents',()=>{
 const draft=renderPrivacyDraft(input),pdf=privacyDraftPdf(draft);
 assert.ok(pdf.startsWith('%PDF-1.4'));
 assert.match(pdf,/\/Count [2-9]/);
 assert.equal(pdf.indexOf('xref\n'),Number(pdf.match(/startxref\n(\d+)/)[1]));
 const dir=mkdtempSync(join(tmpdir(),'privacy-pdf-'));
 try{
  const file=join(dir,'draft.pdf');writeFileSync(file,pdf,'ascii');
  const result=execFileSync('pdftotext',[file,'-'],{encoding:'utf8'});
  const normalized=result.replace(/\s+/g,' ');
  assert.ok(normalized.includes('Compañía Ficticia S.A.S.'));
  assert.ok(normalized.includes('privacidad@example.com'));
  assert.ok(normalized.includes('NO FIRMADO'));
  assert.ok(normalized.includes('10. Vigencia.'));
  assert.ok(normalized.includes('Página 1 de'));
  assert.ok(normalized.includes('Página 2 de'));
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test('hex strings prevent PDF syntax injection; unsupported symbols fail rather than corrupt legal names',()=>{
 const draft=renderPrivacyDraft({...input,responsible:'Nombre (A) \\ <script>'});
 const pdf=privacyDraftPdf(draft);
 assert.ok(!pdf.includes('<script>'));
 assert.throws(()=>privacyDraftPdf('not a draft'));
 assert.throws(()=>privacyDraftPdf(renderPrivacyDraft({...input,responsible:'Nombre 🏠'})),/caracteres no compatibles/);
});
test('download uses PDF MIME, extension and exact confirmed draft',()=>{
 const ui=readFileSync(new URL('../src/modules/settings/PrivacyPolicyDraftModule.tsx',import.meta.url),'utf8');
 assert.match(ui,/confirmedDraft===draft/);
 assert.match(ui,/if\(!draft \|\| loading \|\| !confirmed\)return/);
 assert.match(ui,/type:'application\/pdf'/);
 assert.match(ui,/borrador\.pdf/);
 assert.match(ui,/Descargar borrador PDF/);
});

test('external final PDF contains exact policy content and signature space, without draft warning',()=>{
 const text=ownerPolicyFinalText(renderPrivacyDraft({...input,responsible:'Nombre de ensayo'}));
 const pdf=privacyExternalSignaturePdf(text);
 const dir=mkdtempSync(join(tmpdir(),'privacy-final-'));
 try{const file=join(dir,'final.pdf');writeFileSync(file,pdf,'ascii');const extracted=execFileSync('pdftotext',[file,'-'],{encoding:'utf8'}).replace(/\s+/g,' ');assert.ok(extracted.includes('TEXTO FINAL PARA FIRMA EXTERNA'));assert.ok(extracted.includes('Firma del representante autorizado:'));assert.ok(extracted.includes('10. Vigencia.'));assert.ok(!extracted.includes('NO PUBLICAR'));assert.ok(!extracted.includes('BORRADOR'));}finally{rmSync(dir,{recursive:true,force:true});}
});
