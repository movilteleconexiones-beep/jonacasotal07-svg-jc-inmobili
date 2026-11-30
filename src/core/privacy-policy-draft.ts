/** Candidate for review; derived from the approved own-agency policy v1.2, without its identity or approval.
 * No caller of this module may use its output to assert signature or legal approval.
 */
export const PRIVACY_DRAFT_TEMPLATE = 'CO-INMOBILIARIA-BORRADOR-1';
export interface PrivacyDraftInput {
  agency: string; responsible: string; taxId: string; address: string; phone: string;
  email: string; area: string; services: string; retention: string; country: string;
}
const clean = (value: string) => value.replace(/[\u0000-\u001f\u007f]/g,' ').trim();
export function privacyDraftErrors(input: PrivacyDraftInput): string[] {
  const errors: string[] = [];
  if (input.country !== 'CO') errors.push('País pendiente de revisión jurídica específica.');
  for (const key of ['agency','responsible','taxId','address','phone','email','area','services','retention'] as const) {
    if (!clean(input[key]) || clean(input[key]).length > (key==='services'||key==='retention'?1000:220)) errors.push('Completa el campo '+key+'.');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean(input.email))) errors.push('Correo de privacidad inválido.');
  if (!/^[+0-9().\s-]{7,25}$/.test(clean(input.phone))) errors.push('Teléfono inválido.');
  return errors;
}
export function renderPrivacyDraft(input: PrivacyDraftInput): string {
  const errors=privacyDraftErrors(input);
  if (errors.length) throw new Error(errors.join(' '));
  const x=Object.fromEntries(Object.entries(input).map(([k,v])=>[k,clean(v)])) as unknown as PrivacyDraftInput;
  return [
    'BORRADOR PARA REVISIÓN — NO APROBADO, NO FIRMADO, NO PUBLICAR',
    'Política de tratamiento de datos personales — '+x.agency,
    'Plantilla candidata '+PRIVACY_DRAFT_TEMPLATE+' (derivada de la política inmobiliaria v1.2 de INMOJCO, no de su firma).',
    'Responsable: '+x.responsible+' | Identificación: '+x.taxId,
    'Domicilio y notificaciones: '+x.address+' | Teléfono: '+x.phone,
    'Consultas y reclamos: '+x.email+' | Área responsable: '+x.area,
    'Servicios declarados: '+x.services,
    '1. Responsable y ámbito. '+x.responsible+' determina las finalidades y medios de su actividad inmobiliaria. Esta política no cubre a otras agencias ni sustituye las condiciones del proveedor SaaS. Se aplica a los servicios efectivamente declarados.',
    '2. Datos y restricciones. Solo se tratarán los datos de identificación, contacto, expedientes, inmuebles, contratos y pagos necesarios para las finalidades declaradas. Los datos crediticios, sensibles y de menores requieren las garantías especiales aplicables; no se recolectan por defecto.',
    '3. Finalidades. Atención de consultas, visitas y negocios solicitados; verificación de la facultad de disposición, consignación, contratación, administración y rendición de cuentas únicamente cuando correspondan a los servicios declarados. La publicidad no necesaria para el servicio requiere autorización separada cuando proceda. No se cruzarán datos entre inmobiliarias.',
    '4. Autorización y publicación. El titular recibirá información previa sobre las finalidades, derechos y canales. Cuando proceda, se obtendrá autorización previa, expresa, informada y demostrable, sin casillas preseleccionadas. Se publicarán inmuebles únicamente con autorización o facultad válida y se retirarán cuando dejen de estar disponibles.',
    '5. Información financiera. Las consultas y reportes crediticios, si corresponden, requieren soporte legal y autorizaciones específicas; se protegerán los derechos de consulta y rectificación. Las decisiones significativas tendrán revisión humana cuando corresponda.',
    '6. Cobranzas y publicidad. Se respetarán canales autorizados y las reglas aplicables de la Ley 2300 de 2023: cobranza lunes a viernes de 7 a. m. a 7 p. m., sábados de 8 a. m. a 3 p. m.; no domingos ni festivos. Tras contacto directo no se usarán distintos canales durante una misma semana ni más de un contacto al día cuando aplique. Se respetará el cese de publicidad y la prohibición de contactar referencias para cobranza.',
    '7. Derechos. Conocer, actualizar, rectificar y acceder a los datos; solicitar prueba de autorización e información de uso; solicitar supresión o revocación cuando proceda y presentar queja ante la SIC según los requisitos legales. Consultas a '+x.email+' en diez días hábiles, prorrogables motivadamente hasta cinco; reclamos completos en quince días hábiles desde el día siguiente de recepción, prorrogables hasta ocho con aviso motivado.',
    '8. Encargados y seguridad. La inmobiliaria mantiene responsabilidad por sus finalidades. INMOJCO y otros encargados operarán bajo instrucciones y acuerdos aplicables. Acceso limitado por roles, autenticación y trazabilidad. No se garantiza seguridad absoluta. Las transmisiones y transferencias internacionales deben evaluarse y documentarse según corresponda.',
    '9. Retención e incidentes. Plazos declarados para revisión: '+x.retention+'. Se respetarán los términos legales y la limitación por finalidad; la regla comercial de diez años cuando proceda no se extiende automáticamente a todos los datos. Los incidentes se evaluarán y reportarán cuando sea obligatorio, incluidos los reportes a la SIC dentro de quince días hábiles cuando aplique.',
    '10. Vigencia. Pendiente de aprobación auténtica y publicación efectiva por su propio responsable. Los cambios sustanciales se comunicarán y requerirán nueva autorización cuando corresponda. Este borrador no acredita matrícula ni habilitación comercial.',
    'Marco de referencia de la plantilla: Ley 1581 de 2012; Decreto 1074 de 2015; Ley 1266 de 2008 y Ley 2157 de 2021 cuando apliquen; Ley 2300 de 2023; Ley 962 de 2005. Validar normas vigentes, finalidades y obligaciones específicas antes de aprobación.'
  ].join('\n\n');
}

export const PRIVACY_AREA_SUGGESTION = 'Administración y atención al cliente';
export const PRIVACY_RETENTION_SUGGESTION = 'Los datos personales serán conservados durante el tiempo necesario para cumplir las finalidades autorizadas, las obligaciones contractuales, comerciales, contables, tributarias y legales aplicables. Una vez cumplidas dichas finalidades y vencidos los plazos legales de conservación, los datos serán eliminados o anonimizados de manera segura, salvo que exista una obligación legal de conservarlos.';
export const PRIVACY_SERVICES_SUGGESTION = 'Comercialización, venta, arrendamiento, consignación, promoción y administración de bienes inmuebles, gestión de contratos inmobiliarios y atención a propietarios, arrendatarios y clientes.';
/** Only tenant-scoped existing data. Never infer a legal representative or tax ID from a login. */
export function prefillPrivacyDraft(org: {name?:string;legalName?:string;taxId?:string;phone?:string;email?:string}, brand:{country:string;publicOfficeAddress?:string;phone?:string;email?:string;publicServices:{title:string}[]}): PrivacyDraftInput {
 return {agency:org.name||'',country:brand.country,responsible:org.legalName||'',taxId:org.taxId||'',address:brand.publicOfficeAddress||'',phone:brand.phone||org.phone||'',email:brand.email||org.email||'',area:PRIVACY_AREA_SUGGESTION,services:brand.publicServices.map(s=>s.title).join('; '),retention:PRIVACY_RETENTION_SUGGESTION};
}

/** Exact text for owner adoption; still not signed until the authenticated RPC commits. */
export function ownerPolicyFinalText(draft:string):string {
 return draft.replaceAll("BORRADOR PARA REVISIÓN — NO APROBADO, NO FIRMADO, NO PUBLICAR\n\n","").replaceAll("Plantilla candidata CO-INMOBILIARIA-BORRADOR-1 (derivada de la política inmobiliaria v1.2 de INMOJCO, no de su firma).\n\n","Versión de plantilla CO-INMOBILIARIA-AUTOGESTION-1.\n\n").replaceAll("Plazos declarados para revisión: ","Plazos de conservación declarados: ").replaceAll("Pendiente de aprobación auténtica y publicación efectiva por su propio responsable.","Rige desde su adopción y publicación por su responsable.").replaceAll("Este borrador no acredita matrícula ni habilitación comercial.","Esta política no acredita matrícula ni habilitación comercial.").replaceAll("Marco de referencia de la plantilla:","Marco de referencia:").replaceAll(" Validar normas vigentes, finalidades y obligaciones específicas antes de aprobación.","");
}
