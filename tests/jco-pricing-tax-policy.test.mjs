import assert from 'node:assert/strict';
import test from 'node:test';
import { JCO_MONTHLY_2027_COP, JCO_APPROVED_PRICES_COP, JCO_SELLER_RUT_2026, getJcoTaxDecision } from '../src/core/jco-pricing-tax-policy.ts';

test('historical 2026 catalog contains exactly seven positive integer COP amounts', () => {
  assert.deepEqual(JCO_APPROVED_PRICES_COP, {
    BASIC: 167470, PRO: 347720, ENTERPRISE: 389900,
    BASIC_ANNUAL: 1039000, PRO_ANNUAL: 1949000,
    ENTERPRISE_ANNUAL: 3899000, LIFETIME: 6490000,
  });
  assert.ok(Object.values(JCO_APPROVED_PRICES_COP).every(Number.isSafeInteger));
});

test('2026 RUT responsibility 49: do not collect or advertise IVA in seller totals', () => {
  assert.equal(JCO_SELLER_RUT_2026.responsibilityCode,'49');
  assert.equal(JCO_SELLER_RUT_2026.vatRegime,'NON_RESPONSIBLE');
  assert.deepEqual(getJcoTaxDecision('PRO','2026-12-31'), {
    kind:'2026_final_price', amountCop:347720,
    sellerVatRegime:'NON_RESPONSIBLE',vatChargedCop:0,
  });
});

test('2027 does not invent VAT rate or authorize automatic charge', () => {
  assert.deepEqual(getJcoTaxDecision('PRO','2027-01-01'), {
    kind:'tax_configuration_required',baseAmountCop:397720,effectiveFrom:'2027-01-01',
  });
});

test('invalid dates are rejected', () => {
  assert.throws(() => getJcoTaxDecision('BASIC','2027-02-30'));
  assert.throws(() => getJcoTaxDecision('BASIC','2027-1-1'));
});

test('six 2027 monthly COP prices and bundle savings', () => {
  assert.deepEqual(JCO_MONTHLY_2027_COP, {
    CONTABLE: { BASIC: 97470, PRO: 227720 },
    INMOJCO: { BASIC: 167470, PRO: 397720 },
    INTEGRAL: { BASIC: 247470, PRO: 557720 },
  });
  const { CONTABLE, INMOJCO, INTEGRAL } = JCO_MONTHLY_2027_COP;
  for (const tier of ['BASIC','PRO']) {
    assert.equal(CONTABLE[tier]+INMOJCO[tier]-INTEGRAL[tier], tier==='BASIC'?17470:67720);
    assert.equal(getJcoTaxDecision(tier,'2027-01-01').baseAmountCop, INMOJCO[tier]);
  }
});
