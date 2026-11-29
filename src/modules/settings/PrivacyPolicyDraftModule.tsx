import { useMemo, useState } from 'react';
import { useAuth } from '../../core/auth-context';
import { useTenantBranding } from '../../core/use-tenant-branding';
import { AgencyPolicySignature } from './AgencyPolicySignature';
import { privacyDraftErrors, renderPrivacyDraft, type PrivacyDraftInput } from '../../core/privacy-policy-draft';

export function PrivacyPolicyDraftModule({onClose}:{onClose:()=>void}) {
  const {activeMembership,can}=useAuth();
  const {branding,loading}=useTenantBranding();
  const [fields,setFields]=useState<Partial<PrivacyDraftInput>>({});
  const input:PrivacyDraftInput={
    agency:activeMembership?.organization.name||'',country:branding.country,
    responsible:activeMembership?.organization.legalName||'',taxId:activeMembership?.organization.taxId||'',address:branding.publicOfficeAddress||'',phone:branding.phone||'',
    email:branding.email||'',area:'',services:branding.publicServices.map(s=>s.title).join('; '),retention:'',
    ...fields,
  };
  const errors=privacyDraftErrors(input);
  const draft=useMemo(()=>errors.length?'':renderPrivacyDraft(input),[JSON.stringify(input)]);
  if (!activeMembership || !can('settings.edit')) return null;
  const rows:Array<[keyof PrivacyDraftInput,string]>=[
    ['responsible','Responsable legal (nombre o razón social)'],['taxId','Identificación tributaria'],
    ['address','Domicilio y notificaciones'],['phone','Teléfono'],['email','Correo de privacidad y PQR'],
    ['area','Área responsable de atención'],['services','Servicios que efectivamente presta'],
    ['retention','Criterios y plazos de conservación de datos'],
  ];
  function download() {
    if(!draft || loading)return;
    const url=URL.createObjectURL(new Blob([draft],{type:'text/plain;charset=utf-8'}));
    const link=document.createElement('a');
    link.href=url;link.download='politica-privacidad-'+activeMembership!.organization.slug+'-borrador.txt';
    link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <section className="space-y-4 rounded-2xl border bg-white p-5">
    <button type="button" onClick={onClose} className="rounded-lg border px-3 py-2 text-sm">Volver a configuración</button>
    <h2 className="text-xl font-bold">Políticas de privacidad de mi inmobiliaria</h2>
    <p className="text-sm text-slate-600">Completa los datos reales de la entidad responsable. Los datos de contacto y servicios de tu configuración son sugerencias; comprueba su exactitud.</p>
    <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">Borrador para revisión. La firma y publicación requieren revisión del documento y verificación del representante. No sustituye ni revoca tu política vigente.</p>
    <div className="text-sm font-semibold">{input.agency} · {input.country}</div>
    {loading ? <p>Consultando identidad de la inmobiliaria…</p> : <div className="grid gap-3 md:grid-cols-2">
      {rows.map(([key,label])=><label key={key} className="block text-sm font-medium">
        {label}
        <textarea rows={key==='services'||key==='retention'?3:1} maxLength={key==='services'||key==='retention'?1000:220} value={input[key]} onChange={e=>setFields(current=>({...current,[key]:e.target.value}))} className="mt-1 block w-full rounded-lg border p-2"/>
      </label>)}
    </div>}
    {!loading && errors.length>0 && <p className="text-xs text-slate-600">Completa todos los campos. {input.country!=='CO'?'Este país requiere una plantilla normativa específica.':''}</p>}
    {draft && !loading && <><pre className="max-h-96 overflow-auto whitespace-pre-wrap rounded-lg border bg-stone-50 p-4 text-sm">{draft}</pre><button type="button" onClick={download} className="rounded-lg bg-slate-900 px-4 py-2 text-white">Descargar borrador</button></>}
    {!loading&&<AgencyPolicySignature key={activeMembership.organization.id} organizationId={activeMembership.organization.id} draft={draft}/>}
  </section>;
}
