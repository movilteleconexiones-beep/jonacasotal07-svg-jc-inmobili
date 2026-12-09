import {useEffect,useState} from 'react';
import {validateSignedLeasePdf} from '../../core/signed-lease-pdf';
import {supabase} from '../../lib/supabase';
import {useAuth} from '../../core/auth-context';
import {PolicyMfaEnrollment} from '../../components/PolicyMfaEnrollment';
import {ownerPolicyFinalText} from '../../core/privacy-policy-draft';
import {privacyExternalSignaturePdf} from '../../core/privacy-draft-pdf';
interface Reviewed {document_id:string;template_version:string;document_sha256:string;reviewed_at:string;published_url:string|null}
export function AgencyPolicySignature({organizationId,draft}:{organizationId:string;draft:string}) {
 const {activeMembership,can}=useAuth();
 const owner=Boolean(activeMembership?.roles.some(role=>role.active&&role.key==='ORGANIZATION_OWNER'&&role.organizationId===organizationId))&&can('settings.edit');
 const [list,setList]=useState<Reviewed[]>([]);
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[code,setCode]=useState(''),[factor,setFactor]=useState(''),[factors,setFactors]=useState<{id:string;friendly_name?:string}[]>([]);
 const [url,setUrl]=useState('');
 const [selfAuthority,setSelfAuthority]=useState(false),[selfAccepted,setSelfAccepted]=useState(false),[selfOpen,setSelfOpen]=useState(false);
 const selfText=draft?ownerPolicyFinalText(draft):'';
 const [intakeNotice,setIntakeNotice]=useState('');
 const [externalFile,setExternalFile]=useState<File|null>(null);
 const [externalAccepted,setExternalAccepted]=useState(false);
 const [externalOpen,setExternalOpen]=useState(false),[externalAuthority,setExternalAuthority]=useState(false),[externalPublish,setExternalPublish]=useState(false);
 const [received,setReceived]=useState<{id:string;sha:string;draft:string}|null>(null);
 const [pendingUpload,setPendingUpload]=useState<{id:string;draft:string;file:File;path:string}|null>(null);
 useEffect(()=>{setExternalAccepted(false);setExternalFile(null);setPendingUpload(null);setReceived(null);setExternalOpen(false);setExternalAuthority(false);setExternalPublish(false);setSelfAuthority(false);setSelfAccepted(false);setSelfOpen(false);setCode('');},[draft]);
 useEffect(()=>{
  if(!owner)return;
  let live=true;
  void supabase.rpc('list_agency_policies_for_signature',{target_org:organizationId}).then(({data,error})=>{if(live){if(error)setMessage('Firma todavía no disponible para esta cuenta.');else setList(data||[]);}});
  return()=>{live=false;};
 },[organizationId,owner]);
 if(!owner)return <p className="text-sm">La presentación y firma corresponden al titular autorizado.</p>;
 async function beginSelf(){
  if(busy||!draft)return;setBusy(true);setMessage('');setCode('');setExternalOpen(false);setSelfAuthority(false);setSelfAccepted(false);
  try{const {data,error}=await supabase.auth.mfa.listFactors();if(error)throw Error('No se pudo consultar el autenticador.');const verified=data.totp.filter(f=>f.status==='verified');setFactors(verified);setFactor(verified[0]?.id||'');setSelfOpen(true);}
  catch(e){setMessage(e instanceof Error?e.message:'No disponible.');}finally{setBusy(false);}
 }
 async function adoptSelf(){
  if(busy||!draft||!selfAuthority||!selfAccepted||!factor||!/^\d{6}$/.test(code))return;
  setBusy(true);setMessage('');
  try{
   const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(selfText)))).map(b=>b.toString(16).padStart(2,'0')).join('');
   const {error:mfaError}=await supabase.auth.mfa.challengeAndVerify({factorId:factor,code});setCode('');
   if(mfaError)throw Error('Código inválido o vencido.');
   const {data,error}=await supabase.rpc('adopt_and_publish_own_agency_policy',{target_org:organizationId,draft_text:draft,expected_sha:hash,authority_declared:true,accepted:true});
   if(error||typeof data!=='string'||!/^https:\/\/[a-z0-9]+\.supabase\.co\/functions\/v1\/agency-policy-public\/[0-9a-f-]+$/.test(data))throw Error('No se pudo publicar ni habilitar la recepción. Verifica los datos, la política anterior y la configuración.');
   setUrl(data);setSelfOpen(false);setSelfAccepted(false);setMessage('Política adoptada y publicada. Recepción de consignaciones habilitada.');
  }catch(e){setMessage(e instanceof Error?e.message:'No se completó la adopción.');}finally{setBusy(false);}
 }
 function downloadFinal(){
  if(!draft||busy)return;
  try{
   const pdf=privacyExternalSignaturePdf(selfText);
   const href=URL.createObjectURL(new Blob([pdf],{type:'application/pdf'}));
   const link=document.createElement('a');link.href=href;link.download='politica-final-para-firma.pdf';document.body.appendChild(link);
   try{link.click();}finally{link.remove();setTimeout(()=>URL.revokeObjectURL(href),30000);}
  }catch(e){setMessage(e instanceof Error?e.message:'No se pudo generar el PDF final.');}
 }
 async function sendExternal(){
  if(!externalFile||!externalAccepted||!draft||busy)return;
  setBusy(true);setMessage('');
  try{
   const errorText=await validateSignedLeasePdf(externalFile);
   if(errorText)throw Error(errorText);
   let id=pendingUpload?.draft===draft&&pendingUpload.file===externalFile?pendingUpload.id:null;
   let path=id?pendingUpload!.path:'';
   if(!id){
    const {data:request,error:requestError}=await supabase.rpc('submit_agency_policy_draft',{target_org:organizationId,draft_text:draft});
    if(requestError||!request)throw Error('No se pudo registrar el borrador.');
    const {data:reservation,error:reserveError}=await supabase.rpc('reserve_agency_policy_pdf',{target_org:organizationId,target_request:request});
    if(reserveError||reservation?.length!==1)throw Error('No se pudo reservar la carga del PDF.');
    const row=reservation[0];
    if(typeof row.upload_id!=='string'||typeof row.storage_path!=='string'||!row.storage_path.startsWith(organizationId+'/'))throw Error('Reserva de archivo inválida.');
    const {error:uploadError}=await supabase.storage.from('jco-policy-evidence-private').upload(row.storage_path,externalFile,{contentType:'application/pdf',upsert:false});
    if(uploadError)throw Error('No se pudo confirmar la carga del PDF. No se ha aprobado ningún documento.');
    id=row.upload_id;
    path=row.storage_path;setPendingUpload({id:row.upload_id,draft,file:externalFile,path});
   }
   if(!id||!path)throw Error('No se obtuvo una reserva válida.');
   const {data,error}=await supabase.rpc('confirm_agency_policy_pdf',{target_org:organizationId,target_upload:id});
   if(error||data!==id)throw Error('Carga pendiente de confirmar. Reintenta con el mismo archivo.');
   const {data:stored,error:downloadError}=await supabase.storage.from('jco-policy-evidence-private').download(path);
   if(downloadError||!stored||stored.size!==externalFile.size||await stored.slice(0,5).text()!=='%PDF-')throw Error('No se pudo comprobar el PDF almacenado.');
   const digest=async (blob:Blob)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer()))).map(b=>b.toString(16).padStart(2,'0')).join('');
   const sha=await digest(stored);
   if(sha!==await digest(externalFile))throw Error('El archivo almacenado no coincide.');
   setReceived({id,sha,draft});setExternalAuthority(false);setExternalPublish(false);
   setExternalAccepted(false);setExternalFile(null);setPendingUpload(null);
   setMessage('PDF recibido y comprobado byte a byte mediante SHA-256. Falta tu declaración y autorización.');
  }catch(e){setMessage(e instanceof Error?e.message:'No fue posible enviar el documento.');}finally{setBusy(false);}
 }
 async function beginExternal(){
  if(busy||!received||received.draft!==draft)return;
  setBusy(true);setCode('');setMessage('');setSelfOpen(false);setExternalAuthority(false);setExternalPublish(false);
  try{const {data,error}=await supabase.auth.mfa.listFactors();if(error)throw Error('No se pudo consultar el autenticador.');const verified=data.totp.filter(f=>f.status==='verified');setFactors(verified);setFactor(verified[0]?.id||'');setExternalOpen(true);}
  catch(e){setMessage(e instanceof Error?e.message:'No disponible.');}finally{setBusy(false);}
 }
 async function adoptExternal(){
  if(busy||!received||received.draft!==draft||!externalAuthority||!externalPublish||!factor||!/^\d{6}$/.test(code))return;
  setBusy(true);setMessage('');
  try{
   const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(selfText)))).map(b=>b.toString(16).padStart(2,'0')).join('');
   const {error:mfaError}=await supabase.auth.mfa.challengeAndVerify({factorId:factor,code});setCode('');if(mfaError)throw Error('Código inválido.');
   const {data,error}=await supabase.rpc('adopt_and_publish_own_external_policy',{target_org:organizationId,draft_text:draft,expected_sha:hash,target_upload:received.id,pdf_sha:received.sha,authority_declared:true,accepted:true,external_signed_declared:true});
   if(error||typeof data!=='string'||!/^https:\/\/[a-z0-9]+\.supabase\.co\/functions\/v1\/agency-policy-public\/[0-9a-f-]+$/.test(data))throw Error('No se pudo publicar y habilitar.');
   setUrl(data);setExternalOpen(false);setReceived(null);setMessage('Política publicada y consignaciones habilitadas. El original firmado permanece privado.');
  }catch(e){setMessage(e instanceof Error?e.message:'No se completó la autorización.');}finally{setBusy(false);}
 }
 async function setIntake(enabled:boolean){
  if(busy||!owner)return;
  setBusy(true);setIntakeNotice('');
  try{
   const {data,error}=await supabase.rpc('set_agency_public_intake',{target_org:organizationId,desired_enabled:enabled});
   if(error||data!==enabled)throw Error(enabled?'Publica primero tu política aprobada y verifica que el portal esté activo.':'No se pudo deshabilitar la recepción.');
   setIntakeNotice(enabled?'Recepción de consignaciones habilitada.':'Recepción de consignaciones deshabilitada.');
  }catch(e){setIntakeNotice(e instanceof Error?e.message:'No se pudo actualizar la recepción.');}finally{setBusy(false);}
 }
 return <section className="space-y-3 rounded-xl border p-4">
  <h3 className="font-semibold">Revisión y firma electrónica</h3>
  <p className="text-sm">El titular de esta inmobiliaria revisa y adopta su propia política. No necesitas aprobación de Administración central. La autenticación protege la cuenta; la representación legal y el contenido son declarados bajo responsabilidad del titular.</p>
  <button type="button" disabled={busy||!draft} onClick={()=>void beginSelf()} className="rounded-lg border px-4 py-2 disabled:opacity-50">Revisar y firmar mi política</button>
  {selfOpen&&<div className="space-y-3 rounded-lg border p-3">
   <h4 className="font-semibold">Texto exacto para adopción</h4><pre className="max-h-96 overflow-auto whitespace-pre-wrap rounded-lg border p-3">{selfText}</pre>
   <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={selfAuthority} disabled={busy} onChange={e=>setSelfAuthority(e.target.checked)}/>Declaro que soy el representante autorizado de esta inmobiliaria y asumo la responsabilidad de la veracidad de los datos y del cumplimiento de sus obligaciones.</label>
   <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={selfAccepted} disabled={busy} onChange={e=>setSelfAccepted(e.target.checked)}/>He revisado el texto exacto, lo adopto como política de esta inmobiliaria y autorizo la publicación y habilitación de recepción pública.</label>
   {factors.length===0?<PolicyMfaEnrollment onEnabled={()=>void beginSelf()}/>:<>
    <label className="block text-sm">Autenticador<select value={factor} disabled={busy} onChange={e=>setFactor(e.target.value)} className="block rounded border p-2">{factors.map((f,i)=><option key={f.id} value={f.id}>{f.friendly_name||'Autenticador '+(i+1)}</option>)}</select></label>
    <label className="block text-sm">Código de seis dígitos<input value={code} inputMode="numeric" autoComplete="one-time-code" maxLength={6} disabled={busy} onChange={e=>setCode(e.target.value.replace(/\D/g,''))} className="block rounded border p-2"/></label>
    <button type="button" disabled={busy||!selfAuthority||!selfAccepted||!/^\d{6}$/.test(code)} onClick={()=>void adoptSelf()} className="rounded-lg bg-slate-900 text-white px-4 py-2 disabled:opacity-50">Firmar, publicar y habilitar</button>
   </>}
  </div>}
  <div className="space-y-2 rounded-lg border p-3">
   <h4 className="font-semibold">Subir documento firmado externamente</h4>
   <p className="text-sm">Adjunta únicamente el documento final firmado por el responsable. La carga queda privada y no habilita consignaciones. Podrás autorizar la publicación sin revisión de Administración central. El sistema comprueba archivo e integridad; tú declaras la autenticidad de la firma y la coincidencia del texto.</p>
   <button type="button" disabled={busy||!draft} onClick={downloadFinal} className="rounded-lg border px-4 py-2 disabled:opacity-50">Descargar texto final PDF para firmar externamente</button>
   <label className="block text-sm">Seleccionar PDF firmado<input type="file" accept=".pdf,application/pdf" disabled={busy||!draft} onChange={e=>{setExternalFile(e.currentTarget.files?.[0]||null);setExternalAccepted(false);setPendingUpload(null);setReceived(null);setExternalOpen(false);}} className="block w-full rounded border p-2"/></label>
   <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={externalAccepted} disabled={busy||!externalFile||!draft} onChange={e=>setExternalAccepted(e.target.checked)}/>Confirmo que adjunto mi documento final firmado y tengo autorización para hacerlo.</label>
   <button type="button" disabled={busy||!draft||!externalFile||!externalAccepted} onClick={()=>void sendExternal()} className="rounded-lg border px-4 py-2 disabled:opacity-50">Cargar y comprobar PDF firmado</button>
   {received&&<button type="button" disabled={busy} onClick={()=>void beginExternal()} className="rounded border px-3 py-2">Revisar texto y autorizar publicación</button>}
   {externalOpen&&received&&<div className="space-y-3 rounded border p-3">
    <pre className="max-h-96 overflow-auto whitespace-pre-wrap rounded border p-3">{selfText}</pre><p className="break-all text-xs">SHA-256 del PDF comprobado: {received.sha}</p>
    <label className="flex gap-2 text-sm"><input type="checkbox" checked={externalAuthority} disabled={busy} onChange={e=>setExternalAuthority(e.target.checked)}/>Declaro que soy representante autorizado y que el PDF contiene mi política auténticamente firmada, coincidente con este texto.</label>
    <label className="flex gap-2 text-sm"><input type="checkbox" checked={externalPublish} disabled={busy} onChange={e=>setExternalPublish(e.target.checked)}/>Adopto el texto exacto y autorizo su publicación y la recepción pública. El PDF original quedará privado.</label>
    {factors.length===0?<PolicyMfaEnrollment onEnabled={()=>void beginExternal()}/>:<>
    <label className="block text-sm">Autenticador<select value={factor} disabled={busy} onChange={e=>setFactor(e.target.value)} className="block rounded border p-2">{factors.map((f,i)=><option key={f.id} value={f.id}>{f.friendly_name||'Autenticador '+(i+1)}</option>)}</select></label>
    <label className="block text-sm">Código de seis dígitos<input value={code} inputMode="numeric" autoComplete="one-time-code" maxLength={6} disabled={busy} onChange={e=>setCode(e.target.value.replace(/\D/g,''))} className="block rounded border p-2"/></label>
    <button type="button" disabled={busy||!externalAuthority||!externalPublish||!/^\d{6}$/.test(code)} onClick={()=>void adoptExternal()} className="rounded bg-slate-900 text-white px-4 py-2 disabled:opacity-50">Publicar y habilitar recepción</button></>}
   </div>}
  </div>
  {list.filter(item=>item.published_url&&/^https:\/\/[a-z0-9]+\.supabase\.co\/functions\/v1\/agency-policy-public\/[0-9a-f-]+$/.test(item.published_url)).map(item=><div key={item.document_id} className="flex flex-wrap gap-2 items-center"><span>{item.template_version}</span><a href={item.published_url!} target="_blank" rel="noopener noreferrer" className="underline">Consultar publicación registrada</a></div>)}
  {message&&<p role="status" className="text-sm">{message}</p>}
  {url&&<a href={url} target="_blank" rel="noopener noreferrer" className="underline">Consultar política publicada</a>}
  <div className="space-y-2 border-t pt-3"><h4 className="font-semibold">Recepción pública de consignaciones</h4><p className="text-sm">Habilita la recepción solo después de firmar y publicar tu política. Puedes deshabilitarla cuando lo necesites.</p><div className="flex flex-wrap gap-2"><button type="button" disabled={busy||!(url||list.some(item=>item.published_url))} onClick={()=>void setIntake(true)} className="rounded-lg border px-3 py-2 disabled:opacity-50">Habilitar consignaciones</button><button type="button" disabled={busy} onClick={()=>void setIntake(false)} className="rounded-lg border px-3 py-2">Deshabilitar consignaciones</button></div>{intakeNotice&&<p role="status" className="text-sm">{intakeNotice}</p>}</div>
 </section>;
}
