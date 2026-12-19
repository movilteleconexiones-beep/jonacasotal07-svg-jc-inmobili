// Offline structural fixtures only. No actual taxpayer data, numbering or signer.
// Zero taxes are synthetic fixture data, independent of the seller's tax status.
import {cop, identifier} from './identifiers.mjs'
import {planScenarios} from './plan.mjs'

const common = 'urn:oasis:names:specification:ubl:schema:xsd:'
const profiles = {
  Invoice: ['01', 'InvoicedQuantity', 'LegalMonetaryTotal', 'Factura Electrónica de Venta'],
  CreditNote: ['91', 'CreditedQuantity', 'LegalMonetaryTotal', 'Nota Crédito de Factura Electrónica de Venta'],
  DebitNote: ['92', 'DebitedQuantity', 'RequestedMonetaryTotal', 'Nota Débito de Factura Electrónica de Venta'],
}
const fixture = {technicalKey:'0'.repeat(40), softwarePin:'00000'}

function party(role, id) {
  return `<cac:Accounting${role}Party><cac:Party><cac:PartyTaxScheme>
  <cbc:RegistrationName>QA ${role}</cbc:RegistrationName><cbc:CompanyID>${id}</cbc:CompanyID>
  <cac:TaxScheme><cbc:ID>ZZ</cbc:ID></cac:TaxScheme>
</cac:PartyTaxScheme></cac:Party></cac:Accounting${role}Party>`
}

// All interpolations originate in the fixed scenario generator or validated numbers.
function render(doc, uuid, parent) {
  const {type, number, date, time, seller, buyer, total, plan} = doc
  const [code, quantity, monetary, label] = profiles[type]
  const amount = cop(total)
  const reference = parent ? `<cac:DiscrepancyResponse>
    <cbc:ReferenceID>${parent.number}</cbc:ReferenceID><cbc:ResponseCode>1</cbc:ResponseCode>
    <cbc:Description>Ajuste de prueba</cbc:Description>
  </cac:DiscrepancyResponse>
  <cac:BillingReference><cac:InvoiceDocumentReference>
    <cbc:ID>${parent.number}</cbc:ID><cbc:UUID schemeName="CUFE-SHA384">${parent.uuid.value}</cbc:UUID>
    <cbc:IssueDate>${date}</cbc:IssueDate>
  </cac:InvoiceDocumentReference></cac:BillingReference>` : ''
  return `<?xml version="1.0" encoding="UTF-8"?>
<${type} xmlns="${common}${type}-2" xmlns:cac="${common}CommonAggregateComponents-2" xmlns:cbc="${common}CommonBasicComponents-2">
  <cbc:UBLVersionID>UBL 2.1</cbc:UBLVersionID>
  <cbc:CustomizationID>${parent ? (type === 'CreditNote' ? '20' : '30') : '10'}</cbc:CustomizationID>
  <cbc:ProfileID>DIAN 2.1: ${label}</cbc:ProfileID>
  <cbc:ProfileExecutionID>2</cbc:ProfileExecutionID>
  <cbc:ID>${number}</cbc:ID><cbc:UUID schemeID="2" schemeName="${uuid.scheme}">${uuid.value}</cbc:UUID>
  <cbc:IssueDate>${date}</cbc:IssueDate><cbc:IssueTime>${time}</cbc:IssueTime>
  ${type === "DebitNote" ? "" : `<cbc:${type}TypeCode>${code}</cbc:${type}TypeCode>`}
  <cbc:Note>BORRADOR QA SIN VALIDEZ FISCAL</cbc:Note>
  <cbc:DocumentCurrencyCode>COP</cbc:DocumentCurrencyCode><cbc:LineCountNumeric>1</cbc:LineCountNumeric>
  ${reference}
  ${party('Supplier', seller)}
  ${party('Customer', buyer)}
  <cac:${monetary}>
    <cbc:LineExtensionAmount currencyID="COP">${amount}</cbc:LineExtensionAmount>
    <cbc:PayableAmount currencyID="COP">${amount}</cbc:PayableAmount>
  </cac:${monetary}>
  <cac:${type}Line>
    <cbc:ID>1</cbc:ID><cbc:${quantity} unitCode="EA">1</cbc:${quantity}>
    <cbc:LineExtensionAmount currencyID="COP">${amount}</cbc:LineExtensionAmount>
    <cac:Item><cbc:Description>QA Sistema Inmobiliario JCO ${plan}</cbc:Description></cac:Item>
    <cac:Price><cbc:PriceAmount currencyID="COP">${amount}</cbc:PriceAmount></cac:Price>
  </cac:${type}Line>
</${type}>`
}

export function offlineDrafts() {
  const invoices = new Map()
  return planScenarios().map(({key,type,reference,amountInCents,plan}, index) => {
    const parent = invoices.get(reference)
    if (type !== 'Invoice' && !parent) throw Error('Missing invoice')
    const doc = {type, plan, number:'QA' + (index + 1), date:'2026-12-18',
      time:parent ? '10:01:00-05:00' : '10:00:00-05:00', environment:'2',
      seller:'000000001', buyer:'000000002', base:amountInCents,
      iva:0, inc:0, ica:0, total:amountInCents}
    const uuid = identifier(doc, fixture)
    const draft = {key, number:doc.number, uuid, xml:render(doc, uuid, parent)}
    if (!parent) invoices.set(key, draft)
    return draft
  })
}
