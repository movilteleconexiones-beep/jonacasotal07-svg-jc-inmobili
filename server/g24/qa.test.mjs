import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {planScenarios, eligibleScenarios} from './plan.mjs'

// Exercise the portable SQL statements only. PostgreSQL ACL and PL/pgSQL require the clone.
const sql = readFileSync(new URL('./sandbox.sql', import.meta.url), 'utf8')
function fixture(t) {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec(`attach ':memory:' as public; attach ':memory:' as private;
    create table public.payment_orders(id text primary key, provider_transaction_id text,
      organization_id text, plan_id text, amount_in_cents integer, currency text,
      approved_at text, provider text, environment text, billing_mode text, status text,
      fulfillment_status text);`)
  db.exec(sql.match(/create table[^;]+;/i)[0])
  const collect = db.prepare(sql.split('-- collect:start')[1].split('-- collect:end')[0])
  const insert = db.prepare('insert into public.payment_orders values (?,?,?,?,?,?,?,?,?,?,?,?)')
  const add = (id, changes = {}) => insert.run(...Object.values({
    id, tx: 'tx-' + id, org: 'qa', plan: 'basic', cents: 16747000, currency: 'COP',
    approved: '2026-12-18T12:00:00Z', provider: 'WOMPI', env: 'sandbox',
    mode: 'SAAS_MONTHLY', status: 'APPROVED', fulfillment: 'APPLIED', ...changes,
  }))
  return {db, add, poll: () => collect.run().changes}
}

test('retains historical price and handles repeat polls and renewals', t => {
  const {db, add, poll} = fixture(t)
  add(1, {cents: 14990000})
  add(2)
  add(3, {plan: 'pro', cents: 34772000})
  assert.equal(poll(), 3)
  assert.equal(poll(), 0)
  assert.deepEqual(db.prepare('select amount_in_cents from private.g24_sandbox_queue order by order_id')
    .all().map(r => r.amount_in_cents), [14990000,16747000,34772000])
})
test('excludes live, incomplete, unrelated and invalid payments', t => {
  const {add, poll} = fixture(t)
  ;[{env:'production'}, {status:'DECLINED'}, {status:'PENDING'}, {fulfillment:'REVIEW_REQUIRED'},
    {tx:null}, {tx:'  '}, {currency:'USD'}, {cents:0}, {cents:-1}, {approved:null},
    {provider:'OTHER'}, {mode:'TRIAL'}].forEach((changes, i) => add(i, changes))
  assert.equal(poll(), 0)
})
test('transaction reused across orders fails closed', t => {
  const {add, poll} = fixture(t)
  add(1)
  add(2, {tx:' tx-1 '})
  assert.throws(poll, /UNIQUE/)
})
test('50 stable scenario keys and 10 notes of each kind', () => {
  const docs = planScenarios()
  assert.deepEqual(docs, planScenarios())
  assert.equal(new Set(docs.map(d => d.key)).size, 50)
  for (const type of ['CreditNote','DebitNote'])
    assert.equal(docs.filter(d => d.type === type).length, 10)
})
test('notes require accepted parent and accepted scenarios are skipped', () => {
  const first = eligibleScenarios(new Set())
  assert.equal(first.length, 30)
  assert.ok(first.every(d => d.type === 'Invoice'))
  const accepted = new Set(first.map(d => d.key))
  const notes = eligibleScenarios(accepted)
  assert.equal(notes.length, 20)
  assert.ok(notes.every(d => accepted.has(d.reference)))
  assert.deepEqual(eligibleScenarios(new Set(planScenarios().map(d => d.key))), [])
})

import {identifier, cop} from './identifiers.mjs'
import {offlineDrafts} from './drafts.mjs'
import {spawnSync} from 'node:child_process'

// Public examples only, DIAN Anexo Técnico FEV 1.9, pp. 656, 664–665, 667–668.
// https://www.dian.gov.co/impuestos/factura-electronica/Documents/Anexo-Tecnico-Factura-Electronica-de-Venta-vr-1-9.pdf
const invoice = {type:'Invoice', number:'323200000129', date:'2019-01-16',
  time:'10:53:10-05:00', environment:'1', seller:'700085371', buyer:'800199436',
  base:150000000, iva:28500000, inc:0, ica:0, total:178500000}
const sample = {technicalKey:'693ff6f2a553c3646a063436fd4dd9ded0311471'}
test('DIAN published invoice CUFE', () => {
  assert.equal(identifier(invoice, sample).value,
    '8bb918b19ba22a694f1da11c643b5e9de39adf60311cf179179e9b33381030bcd4c3c3f156c506ed5908f9276f5bd9b4')
})
test('DIAN published credit CUDE', () => {
  const credit = {type:'CreditNote', number:'8110007871', date:'2019-01-12',
    time:'07:00:00-05:00', environment:'1', seller:'900373076', buyer:'8355990',
    base:500000, iva:95000, inc:0, ica:0, total:595000}
  assert.equal(identifier(credit, {softwarePin:'12301'}).value,
    '907e4444decc9e59c160a2fb3b6659b33dc5b632a5008922b9a62f83f757b1c448e47f5867f2b50dbdb96f48c7681168')
})
// The printed input and printed digest disagree in section 11.4.5.
// Keep the published comparison visible until confirmed in habilitación.
{
  const debit = {type:'DebitNote', number:'ND1001', date:'2019-01-18',
    time:'10:58:00-05:00', environment:'2', seller:'900197264', buyer:'10254102',
    base:3000000, iva:0, inc:240000, ica:0, total:3240000}
  const value = identifier(debit, {softwarePin:'10201'}).value
  test('debit CUDE matches SHA384 of the printed input (OpenSSL)', () => {
    assert.equal(value,
      '3fa73a86d57d9341c536afde1f85c4efd9d4591c2c22bce4dfb0e6b0d2e83b8f047a8bde7098292e9d2493e60d1c31da')
  })
  test.todo('DIAN printed debit digest differs from the printed input', () => {
    assert.equal(value,
    'b9483dc2a17167feedf37b6bd67c4204e7b601933e0e389cffbd545e4d0ec370b403cbb41ff656776cb6cb5d8348ecd4')
  })
}
test('rejects ambiguous amounts, bad dates, mixed credentials and environments', () => {
  assert.equal(cop(5),'0.05')
  for (const amount of [1.1,-1,NaN,'123',2**53]) assert.throws(() => cop(amount))
  for (const patch of [{date:'2026-02-29'}, {time:'23:10:00Z'}, {total:1},
    {environment:'3'}, {number:'<invalid>'}, {type:'CreditNote'}])
    assert.throws(() => identifier({...invoice,...patch},sample))
  assert.throws(() => identifier(invoice, {softwarePin:'12301'}))
  assert.notEqual(identifier(invoice,sample).value,
    identifier({...invoice,environment:'2'},sample).value)
})
test('parse 50 XML fixtures and independently recompute hashes from XML', () => {
  const drafts = offlineDrafts()
  assert.deepEqual(drafts, offlineDrafts())
  const result = spawnSync('python3', ['-c', `
import json, sys, hashlib, xml.etree.ElementTree as ET
from decimal import Decimal
rows=json.load(sys.stdin)
assert len(rows)==50
seen={}
for i,row in enumerate(rows):
    root=ET.fromstring(row['xml'])
    kind='Invoice' if i<30 else ('CreditNote' if i<40 else 'DebitNote')
    assert root.tag=='{urn:oasis:names:specification:ubl:schema:xsd:'+kind+'-2}'+kind
    for node in root.iter():
        node.tag=node.tag.split('}')[-1]
    get=root.findtext
    uid=get('UUID')
    assert uid not in seen and get('ProfileExecutionID')=='2'
    assert root.find('UUID').get('schemeID')=='2'
    assert get('DocumentCurrencyCode')=='COP'
    amount=get('./*/PayableAmount')
    assert amount==get(kind+'Line/LineExtensionAmount')==get(kind+'Line/Price/PriceAmount')
    assert Decimal(amount)*100==(100000 if i>=30 else (34772000 if i%2 else 16747000))
    fields=[get('ID'),get('IssueDate'),get('IssueTime'),amount,'010.00040.00030.00',amount,
        get('AccountingSupplierParty/Party/PartyTaxScheme/CompanyID'),
        get('AccountingCustomerParty/Party/PartyTaxScheme/CompanyID'),
        '0'*(40 if i<30 else 5),'2']
    assert hashlib.sha384(''.join(fields).encode()).hexdigest()==uid
    if i>=30:
        ref=root.find('BillingReference/InvoiceDocumentReference')
        assert ref.findtext('UUID')==rows[i-30]['uuid']['value']
        assert seen[ref.findtext('UUID')]==ref.findtext('ID')
    seen[uid]=get('ID')
`], {input:JSON.stringify(drafts),encoding:'utf8'})
  assert.equal(result.status,0,result.stderr)
})
