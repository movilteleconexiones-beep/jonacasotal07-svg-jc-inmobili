import { useMemo, useState } from 'react';
import { AgencyPolicySignature } from './AgencyPolicySignature';
import { privacyDraftPdf } from '../../core/privacy-draft-pdf';
import { useAuth } from '../../core/auth-context';
import { useTenantBranding } from '../../core/use-tenant-branding';
import { privacyDraftErrors, renderPrivacyDraft, prefillPrivacyDraft, PRIVACY_SERVICES_SUGGESTION, type PrivacyDraftInput } from '../../core/privacy-policy-draft';

export function PrivacyPolicyDraftModule({onClose}:{onClose:()=>void}) {
  const {activeMembership,can}=useAuth();
  const {branding,loading}=useTenantBranding();
  const [fields,setFields]=useState<Partial<PrivacyDraftInput>>({});
  const input:PrivacyDraftInput={...prefillPrivacyDraft(activeMembership?.organization||{},branding),...fields};
  const [confirmedDraft,setConfirmedDraft]=useState('');
  const [exportError,setExportError]=useState('');
  const errors=privacyDraftErrors(input);
  const draft=useMemo(()=>errors.length?'':renderPrivacyDraft(input),[JSON.stringify(input)]);
  const confirmed=Boolean(draft && confirmedDraft===draft);
  if (!activeMembership || !can('settings.edit')) return null;
  const rows:Array<[keyof PrivacyDraftInput,string]>=[
    ['responsible','Responsable legal (nombre o razón social)'],['taxId','Identificación tributaria'],
    ['address','Domicilio y notificaciones'],['phone','Teléfono'],['email','Correo de privacidad y PQR'],
    ['area','Área responsable de atención'],['services','Servicios que efectivamente presta'],
    ['retention','Criterios y plazos de conservación de datos'],
  ];
  function download() {
    if(!draft || loading || !confirmed)return;
    setExportError('');
    try{
      const pdf=privacyDraftPdf(draft);
      const url=URL.createObjectURL(new Blob([pdf],{type:'application/pdf'}));
      const link=document.createElement('a');
      link.href=url;link.download='politica-privacidad-'+activeMembership!.organization.slug+'-borrador.pdf';
      document.body.appendChild(link);
      try{link.click();}finally{link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
    }catch(error){setExportError(error instanceof Error?error.message:'No fue posible generar el PDF.');}
  }
  return <section className="space-y-4 rounded-2xl border bg-white p-5">
    <button type="button" onClick={onClose} className="rounded-lg border px-3 py-2 text-sm">Volver a configuración</button>
    <h2 className="text-xl font-bold">Políticas de privacidad de mi inmobiliaria</h2>
    <p className="text-sm text-slate-600">Completa los datos reales de la entidad responsable. Los datos registrados de tu inmobiliaria se precargan; comprueba su exactitud. Puedes usar un correo personal o corporativo que atiendas. El área y la conservación son propuestas editables; confirma que correspondan a tu actividad.</p>
    <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">Borrador para revisión. La firma y publicación requieren revisión propia, declaración de representación y autenticación reforzada. No sustituye ni revoca tu política vigente.</p>
    <div className="text-sm font-semibold">{input.agency} · {input.country}</div>
    {loading ? <p>Consultando identidad de la inmobiliaria…</p> : <div className="grid gap-3 md:grid-cols-2">
      {rows.map(([key,label])=><div key={key}><label className="block text-sm font-medium">
        {label}
        <textarea rows={key==='services'||key==='retention'?3:1} maxLength={key==='services'||key==='retention'?1000:220} value={input[key]} onChange={e=>{setConfirmedDraft('');setFields(current=>({...current,[key]:e.target.value}));}} className="mt-1 block w-full rounded-lg border p-2"/>
      </label>
        {key==='services' && !input.services && <button type="button" className="mt-1 text-xs underline" onClick={()=>{setConfirmedDraft('');setFields(current=>({...current,services:PRIVACY_SERVICES_SUGGESTION}));}}>Usar texto sugerido y editar según mis servicios reales</button>}
      </div>)}
    </div>}
    {!loading && errors.length>0 && <p className="text-xs text-slate-600">Completa todos los campos. {input.country!=='CO'?'Este país requiere una plantilla normativa específica.':''}</p>}
    {draft && !loading && <><label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmedDraft(e.target.checked?draft:'')}/>Confirmo que los datos y las finalidades reflejan mi inmobiliaria. Esta revisión no constituye firma ni aprobación legal.</label><pre className="max-h-96 overflow-auto whitespace-pre-wrap rounded-lg border bg-stone-50 p-4 text-sm">{draft}</pre><button type="button" onClick={download} disabled={!confirmed} className="rounded-lg bg-slate-900 px-4 py-2 text-white disabled:opacity-50">Descargar borrador PDF</button>{exportError&&<p role="alert" className="text-sm text-red-700">{exportError}</p>}</>}
    {!loading&&<AgencyPolicySignature key={activeMembership.organization.id} organizationId={activeMembership.organization.id} draft={confirmed?draft:''}/>}
  </section>;
}
