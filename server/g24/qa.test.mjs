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
