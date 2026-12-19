// Internal QA scenarios only. No fiscal numbering, signing or transmission.
export function planScenarios() {
  const invoices = Array.from({length: 30}, (_, i) => ({
    key: 'qa-invoice-' + (i + 1),
    type: 'Invoice',
    plan: i % 2 ? 'PRO' : 'BASIC',
    amountInCents: i % 2 ? 34772000 : 16747000,
    currency: 'COP',
  }))
  const notes = invoices.slice(0, 20).map((invoice, i) => ({
    ...invoice,
    key: 'qa-note-' + (i + 1),
    type: i < 10 ? 'CreditNote' : 'DebitNote',
    reference: invoice.key,
    amountInCents: 100000,
  }))
  return [...invoices, ...notes]
}

// Supply the invoice keys confirmed as accepted by the habilitación service.
export function eligibleScenarios(acceptedKeys) {
  return planScenarios().filter(doc => !acceptedKeys.has(doc.key)
    && (!doc.reference || acceptedKeys.has(doc.reference)))
}
