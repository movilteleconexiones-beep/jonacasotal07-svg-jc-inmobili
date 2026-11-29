import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {privacyDraftErrors,renderPrivacyDraft} from '../src/core/privacy-policy-draft.ts';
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
