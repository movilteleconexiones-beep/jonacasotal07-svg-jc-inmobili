import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { createClient } from '@supabase/supabase-js';

// Never use this runner against the commercial project or Wompi.
const clone = 'https://zjgstfgiirgjssnihaam.supabase.co';
assert.equal(process.env.JCO_QA96_SUPABASE_URL, clone);
assert.ok(process.env.JCO_QA96_SECRET_KEY);
const makeClient = () => createClient(clone, process.env.JCO_QA96_SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const admin = makeClient();
const clients = [makeClient(), makeClient()];
function checked(result) {
  if (result.error) throw new Error('Supabase error: ' + result.error.code);
  return result.data;
}
const org = checked(await admin.from('organizations').select('id')
  .eq('slug', 'sistema-inmobiliario-jco').single()).id;
const access = checked(await admin.from('organization_billing_access')
  .select('is_test').eq('organization_id', org).single());
assert.equal(access.is_test, true);
const settings = checked(await admin.from('billing_activation_settings')
  .select('production_enabled,sandbox_enabled').eq('id', true).single());
assert.equal(settings.production_enabled, false);
assert.equal(settings.sandbox_enabled, true);
const original = checked(await admin.from('subscriptions')
  .select('id,plan_id,status,billing_mode,current_period_start,current_period_end')
  .eq('organization_id', org).single());
const template = checked(await admin.from('payment_orders')
  .select('plan_id,created_by,billing_mode,amount_in_cents,currency,permission_keys,terms_version_id')
  .eq('organization_id', org).eq('environment', 'sandbox')
  .eq('status', 'APPROVED').limit(1).single());
const run = randomUUID();
const hash = value => createHash('sha256').update(value).digest('hex');
const fixtures = Array.from({ length: 3 }, (_, i) => ({
  ...template, id: randomUUID(), organization_id: org,
  idempotency_key: randomUUID(), environment: 'sandbox',
  reference: 'QA-G203-HTTP-' + run + '-' + i,
  expires_at: new Date(Date.now() - 120000).toISOString(),
}));
const ids = fixtures.map(f => f.id);
const tx = ['same', 'left', 'right'].map(label => 'QA-G203-' + run + '-' + label);
const events = ['same', 'collision'].map(label => hash(run + label));
const payload = hash('synthetic-' + run);
function args(fixture, transaction, event) {
  return {
    p_reference: fixture.reference, p_transaction_id: transaction,
    p_amount_in_cents: fixture.amount_in_cents, p_currency: fixture.currency,
    p_status: 'APPROVED', p_environment: 'sandbox',
    p_event_id: event, p_payload_sha256: payload,
  };
}
async function race(label, left, right) {
  const calls = await Promise.all([left, right].map(async (input, i) => {
    const start = performance.now();
    const result = await clients[i].rpc('process_verified_payment_event', input);
    return { start, end: performance.now(), data: result.data, error: result.error?.code ?? null };
  }));
  assert.ok(Math.max(...calls.map(c => c.start)) < Math.min(...calls.map(c => c.end)),
    label + ': requests did not overlap at client');
  console.log(label, JSON.stringify(calls.map(c => ({
    start_ms: Math.round(c.start), end_ms: Math.round(c.end), result: c.data, error: c.error,
  }))));
  return calls;
}
let inserted = false;
try {
  checked(await admin.from('payment_orders').insert(fixtures));
  inserted = true;
  const same = await race('same order/event', args(fixtures[0], tx[0], events[0]),
    args(fixtures[0], tx[0], events[0]));
  assert.deepEqual(same.map(c => c.error), [null, null]);
  assert.deepEqual(same.map(c => c.data).sort(), ['duplicate', 'processed']);
  const collision = await race('different orders/same event',
    args(fixtures[1], tx[1], events[1]), args(fixtures[2], tx[2], events[1]));
  const rows = checked(await admin.from('payment_orders')
    .select('id,status,fulfillment_status,review_reason').in('id', ids));
  const recorded = checked(await admin.from('payment_events')
    .select('payment_order_id,provider_event_id').in('payment_order_id', ids));
  assert.equal(rows.length, 3);
  assert.equal(recorded.length, 2);
  assert.equal(new Set(recorded.map(e => e.provider_event_id)).size, 2);
  const approved = rows.filter(row => row.status === 'APPROVED');
  assert.equal(approved.length, 2);
  assert.ok(approved.every(row => row.fulfillment_status === 'REVIEW_REQUIRED'
    && row.review_reason === 'expired_order'));
  assert.equal(rows.filter(row => row.status === 'PENDING').length, 1);
  assert.deepEqual(checked(await admin.from('subscriptions')
    .select('id,plan_id,status,billing_mode,current_period_start,current_period_end')
    .eq('organization_id', org).single()), original);
  // An unhandled SQL unique violation is a failure, not a successful conflict response.
  assert.deepEqual(collision.map(c => c.error), [null, null]);
  assert.deepEqual(collision.map(c => c.data).sort(), ['conflict', 'processed']);
  console.log('PASS: overlapping HTTP RPC requests; same-order duplicate and cross-order conflict');
} finally {
  if (inserted) {
    const owned = checked(await admin.from('payment_orders')
      .select('id,reference,organization_id,environment,fulfillment_status').in('id', ids));
    assert.equal(owned.length, 3);
    assert.ok(owned.every(row => row.organization_id === org && row.environment === 'sandbox'
      && fixtures.some(f => f.id === row.id && f.reference === row.reference)
      && ['PENDING', 'REVIEW_REQUIRED'].includes(row.fulfillment_status)),
      'Unexpected fixture state; retain for manual review');
    const activation = checked(await admin.from('audit_log').select('id')
      .in('entity_id', ids).eq('action', 'billing.payment_activated'));
    assert.equal(activation.length, 0, 'Unexpected activation; retain evidence');
    checked(await admin.from('payment_events').delete().in('payment_order_id', ids)
      .in('provider_event_id', events).in('provider_transaction_id', tx));
    assert.equal(checked(await admin.from('payment_events').select('id')
      .in('payment_order_id', ids)).length, 0);
    checked(await admin.from('payment_orders').delete().in('id', ids)
      .eq('organization_id', org).eq('environment', 'sandbox'));
    assert.equal(checked(await admin.from('payment_orders').select('id').in('id', ids)).length, 0);
    console.log('CLEANUP PASS: all three synthetic orders and their events removed');
  }
}
