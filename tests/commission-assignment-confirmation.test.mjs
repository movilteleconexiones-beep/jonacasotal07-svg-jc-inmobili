import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {commissionConfirmationMessage} from '../src/core/commission-confirmation.ts';
import {commissionValueFromRate} from '../src/core/commission-percentage.ts';
const src=readFileSync(new URL('../src/modules/commissions/CommissionsModule.tsx',import.meta.url),'utf8');
test('confirmation displays exact base, rate, calculated amount and beneficiary without rounding away cents',()=>{
 const base={action:'Confirmar comisión asignada',deal:'INM-001',beneficiary:'Asesor QA',type:'Asesor',basis:1800000,rate:10,amount:commissionValueFromRate(1800000,10),currency:'COP'};
 const msg=commissionConfirmationMessage(base);
 assert.match(msg,/Base de cálculo:.*1\.800\.000/);
 assert.match(msg,/Porcentaje: 10 %/);
 assert.match(msg,/VALOR DEFINITIVO DE LA COMISIÓN:.*180\.000/);
 assert.match(msg,/Beneficiario: Asesor QA/);
 assert.match(msg,/Cancelar para revisar/);
 assert.match(commissionConfirmationMessage({...base,basis:99.99,rate:33.33,amount:33.33}),/VALOR DEFINITIVO DE LA COMISIÓN:.*33,33/);
});
test('create requires confirmation before insert and guards duplicate clicks; cancel does not write',()=>{
 const section=src.slice(src.indexOf('async function createCommission'),src.indexOf('async function verifyCommissionStatus'));
 const gate=section.indexOf('if (!window.confirm(confirmation)) return;');
 assert.ok(gate>0&&gate<section.indexOf(".from('commissions').insert("));
 assert.match(section,/createInFlight\.current\) return/);
 assert.ok(section.indexOf('createInFlight.current = true;')<section.indexOf(".from('commissions').insert("));
 assert.match(section,/finally\s*\{\s*createInFlight.current = false;/);
 assert.match(section,/percentage: rate,\s*calculation_basis: basis,\s*amount,/);
});
test('edits and paid confirmation show final value and preserve audit RPCs',()=>{
 const edit=src.slice(src.indexOf('async function editCommission'),src.indexOf('async function cancelCommission'));
 assert.ok(edit.indexOf('window.confirm(commissionConfirmationMessage(')>0);
 assert.ok(edit.indexOf('window.confirm(commissionConfirmationMessage(')<edit.indexOf("supabase.rpc('edit_unpaid_commission'"));
 assert.match(src,/Importe a registrar como pagado: /);
 assert.match(src,/status==='PAID'&&!window\.confirm/);
});
