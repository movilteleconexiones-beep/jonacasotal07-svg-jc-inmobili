import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {privacyDraftErrors,renderPrivacyDraft,prefillPrivacyDraft,PRIVACY_RETENTION_SUGGESTION} from '../src/core/privacy-policy-draft.ts';
const data={agency:'Agencia Alfa',responsible:'Sociedad Alfa SAS',taxId:'123456789',address:'Domicilio Alfa',phone:'+57 3000000000',email:'privacidad@alfa.example',area:'Atención Alfa',services:'Arrendamientos',retention:'Según finalidad y obligaciones',country:'CO'};
test('draft has own identity, mandatory information and no implied approval',()=>{
 assert.deepEqual(privacyDraftErrors(data),[]);
 const a=renderPrivacyDraft(data),b=renderPrivacyDraft({...data,agency:'Agencia Beta',responsible:'Sociedad Beta SAS',email:'privacidad@beta.example'});
 assert.match(a,/NO APROBADO, NO FIRMADO, NO PUBLICAR/);
 assert.ok(a.includes(data.responsible)&&a.includes(data.email));
 assert.ok(!b.includes(data.responsible)&&!b.includes(data.email));
 assert.throws(()=>renderPrivacyDraft({...data,responsible:''}));
 assert.throws(()=>renderPrivacyDraft({...data,country:'MX'}));
});
test('draft has permission-controlled entry and does not write approval',()=>{
 const dashboard=readFileSync(new URL('../src/modules/dashboard/PrivateDashboard.tsx',import.meta.url),'utf8');
 const ui=readFileSync(new URL('../src/modules/settings/PrivacyPolicyDraftModule.tsx',import.meta.url),'utf8');
 assert.match(dashboard,/Políticas de privacidad de mi inmobiliaria/);
 assert.match(dashboard,/PrivacyPolicyDraftModule key=\{organizationId\}/);
 assert.match(ui,/can\('settings.edit'\)/);
 assert.doesNotMatch(ui,/\.rpc\(|\.upsert\(|\.insert\(|\.update\(/);
});

test('prefill uses only existing agency legal/contact data and editable suggestions',()=>{
 const a=prefillPrivacyDraft({name:'Alfa',legalName:'Alfa SAS',taxId:'900000000-1',email:'alfa@gmail.com',phone:'3001234567'},{country:'CO',publicOfficeAddress:'Medellín',publicServices:[{title:'Venta'}]});
 assert.equal(a.responsible,'Alfa SAS');assert.equal(a.taxId,'900000000-1');assert.equal(a.email,'alfa@gmail.com');assert.equal(a.services,'Venta');assert.equal(a.retention,PRIVACY_RETENTION_SUGGESTION);assert.deepEqual(privacyDraftErrors(a),[]);
 const b=prefillPrivacyDraft({name:'Beta'},{country:'CO',publicServices:[]});assert.equal(b.responsible,'');assert.equal(b.taxId,'');assert.equal(b.email,'');assert.equal(b.services,'');assert.ok(privacyDraftErrors(b).length>0);
});
