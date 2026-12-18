import {createHash} from 'node:crypto'

// DIAN Anexo Técnico FEV 1.9 §§11.2, 11.4. COP, single service, no adjustments.
// Pure digest calculation. The draft renderer separately enforces habilitación.
export function cop(cents) {
  if (!Number.isSafeInteger(cents) || cents < 0) throw Error('Invalid COP cents')
  return (BigInt(cents) / 100n) + '.' + String(cents % 100).padStart(2, '0')
}

function check(value, pattern) {
  if (typeof value !== 'string' || !pattern.test(value)) throw Error('Invalid identifier field')
}

export function identifier(doc, credentials) {
  const {type, number, date, time, environment, seller, buyer, base, iva, inc, ica, total} = doc
  if (!['Invoice', 'CreditNote', 'DebitNote'].includes(type)) throw Error('Unsupported type')
  check(number, /^[A-Za-z0-9]{1,20}$/)
  check(date, /^\d{4}-\d{2}-\d{2}$/)
  const instant = new Date(date + 'T00:00:00Z')
  if (!Number.isFinite(+instant) || instant.toISOString().slice(0,10) !== date) throw Error('Invalid date')
  check(time, /^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d-05:00$/)
  check(environment, /^[12]$/)
  check(seller, /^\d{1,15}$/)
  check(buyer, /^\d{1,20}$/)
  const invoice = type === 'Invoice'
  const key = invoice ? credentials?.technicalKey : credentials?.softwarePin
  check(key, invoice ? /^[a-fA-F0-9]{40}$/ : /^\d{5}$/)
  const amounts = [base, iva, inc, ica, total].map(cop)
  if (!base || base + iva + inc + ica !== total) throw Error('Unbalanced service')
  const [net, vat, consumption, municipal, payable] = amounts
  const digest = createHash('sha384')
  for (const field of [number, date, time, net, '01', vat, '04', consumption,
    '03', municipal, payable, seller, buyer, key, environment]) digest.update(field)
  return {scheme: invoice ? 'CUFE-SHA384' : 'CUDE-SHA384', value: digest.digest('hex')}
}
