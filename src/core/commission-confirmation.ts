/** UI confirmation only; the database remains authoritative for calculation and permissions. */
export interface CommissionConfirmation {
  action: string;
  deal: string;
  beneficiary: string;
  type: string;
  basis: number;
  rate: number;
  amount: number;
  currency: string;
}

export function commissionConfirmationMessage(input: CommissionConfirmation): string {
  const money = new Intl.NumberFormat('es-CO', {
    style:'currency', currency:input.currency, currencyDisplay:'code',
    minimumFractionDigits:0, maximumFractionDigits:2,
  });
  const rate = new Intl.NumberFormat('es-CO',{maximumFractionDigits:2});
  return [
    input.action,
    '',
    'Negocio: '+input.deal,
    'Beneficiario: '+input.beneficiary,
    'Tipo: '+input.type,
    'Base de cálculo: '+money.format(input.basis),
    'Porcentaje: '+rate.format(input.rate)+' %',
    'VALOR DEFINITIVO DE LA COMISIÓN: '+money.format(input.amount),
    '',
    'Verifica que el importe corresponde al acuerdo con el beneficiario.',
    'Aceptar para guardar. Cancelar para revisar los datos sin registrar cambios.',
  ].join('\n');
}
