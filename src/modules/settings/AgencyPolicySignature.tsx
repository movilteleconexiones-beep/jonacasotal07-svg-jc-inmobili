import {useEffect,useState} from 'react';
import {supabase} from '../../lib/supabase';
import {useAuth} from '../../core/auth-context';
interface Reviewed {document_id:string;template_version:string;document_sha256:string;reviewed_at:string;published_url:string|null}
interface Document {document_id:string;template_version:string;document_text:string;document_sha256:string}
export function AgencyPolicySignature({organizationId,draft}:{organizationId:string;draft:string}) {
 const {activeMembership,can}=useAuth();
 const owner=Boolean(activeMembership?.roles.some(role=>role.active&&role.key==='ORGANIZATION_OWNER'&&role.organizationId===organizationId))&&can('settings.edit');
 const [list,setList]=useState<Reviewed[]>([]),[doc,setDoc]=useState<Document|null>(null),[accepted,setAccepted]=useState(false);
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[code,setCode]=useState(''),[factor,setFactor]=useState(''),[factors,setFactors]=useState<{id:string;friendly_name?:string}[]>([]);
 const [url,setUrl]=useState('');
 const [intakeNotice,setIntakeNotice]=useState('');
 useEffect(()=>{
  if(!owner)return;
  let live=true;
  void supabase.rpc('list_agency_policies_for_signature',{target_org:organizationId}).then(({data,error})=>{if(live){if(error)setMessage('Firma todavía no disponible para esta cuenta.');else setList(data||[]);}});
  return()=>{live=false;};
 },[organizationId,owner]);
 if(!owner)return <p className="text-sm">La presentación y firma corresponden al titular autorizado.</p>;
 async function submit(){
  if(busy||!draft)return;setBusy(true);setMessage('');
  try{const {data,error}=await supabase.rpc('submit_agency_policy_draft',{target_org:organizationId,draft_text:draft});if(error||!data)throw Error('No se pudo enviar la solicitud.');setMessage('Solicitud de revisión registrada. Referencia: '+data);}
  catch(e){setMessage(e instanceof Error?e.message:'Error de revisión.');}finally{setBusy(false);}
 }
 async function open(id:string){
  if(busy)return;setBusy(true);setAccepted(false);setCode('');setDoc(null);setUrl('');setMessage('');
  try{const {data,error}=await supabase.rpc('get_agency_policy_for_signature',{target_org:organizationId,target_document:id});
   if(error||data?.length!==1)throw Error('Documento no disponible para tu firma.');
   const {data:mfa,error:mfaError}=await supabase.auth.mfa.listFactors();
   if(mfaError)throw Error('No fue posible verificar tus factores de autenticación.');
   const verified=mfa.totp.filter(f=>f.status==='verified');
   setFactors(verified);setFactor(verified[0]?.id||'');setDoc(data[0]);
  }catch(e){setMessage(e instanceof Error?e.message:'No disponible.');}finally{setBusy(false);}
 }
 async function sign(){
  if(!doc||!accepted||!factor||!/^\d{6}$/.test(code)||busy)return;
  setBusy(true);setMessage('');
  try{
   const {error:mfaError}=await supabase.auth.mfa.challengeAndVerify({factorId:factor,code});
   setCode('');
   if(mfaError)throw Error('Código de autenticación inválido o vencido.');
   const {data,error}=await supabase.rpc('sign_and_publish_agency_policy',{target_org:organizationId,target_document:doc.document_id,expected_sha:doc.document_sha256,accepted:true});
   if(error||typeof data!=='string'||!/^https:\/\/[a-z0-9]+\.supabase\.co\/functions\/v1\/agency-policy-public\/[0-9a-f-]+$/.test(data))throw Error('Firma/publicación no completada. Verifica la revisión, representación y habilitación.');
   setUrl(data);setAccepted(false);setMessage('Documento firmado y publicado.');
  }catch(e){setMessage(e instanceof Error?e.message:'No se completó la operación.');}finally{setBusy(false);}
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
  <p className="text-sm">Envía los datos reales del responsable para revisión. Solo un representante verificado puede aceptar el documento final exacto. No se modifica tu política vigente hasta publicar correctamente.</p>
  <button type="button" disabled={busy||!draft} onClick={()=>void submit()} className="rounded-lg border px-4 py-2 disabled:opacity-50">Enviar borrador a revisión</button>
  {list.length===0?<p className="text-sm">No tienes documentos revisados disponibles para firma.</p>:list.map(item=><div key={item.document_id} className="flex flex-wrap gap-2 items-center"><span>{item.template_version}</span><button type="button" disabled={busy} onClick={()=>void open(item.document_id)} className="underline">Revisar documento</button>{item.published_url&&<span>Publicado</span>}</div>)}
  {doc&&<div className="space-y-3">
   <pre className="max-h-96 overflow-auto whitespace-pre-wrap rounded-lg border p-3">{doc.document_text}</pre>
   <p className="break-all text-xs">SHA-256: {doc.document_sha256}</p>
   <label className="flex items-start gap-2"><input type="checkbox" checked={accepted} disabled={busy} onChange={e=>setAccepted(e.target.checked)}/>He leído el documento exacto y, como representante autorizado, acepto su contenido y autorizo su publicación mediante firma electrónica.</label>
   {factors.length===0?<p className="text-sm text-amber-800">Para firmar necesitas un factor TOTP verificado. La habilitación del mecanismo requiere un proceso de enrolamiento seguro.</p>:<>
   <label className="block text-sm">Autenticador<select value={factor} disabled={busy} onChange={e=>setFactor(e.target.value)} className="block rounded border p-2">{factors.map((f,i)=><option key={f.id} value={f.id}>{f.friendly_name||'Autenticador '+(i+1)}</option>)}</select></label>
   <label className="block text-sm">Código de seis dígitos<input inputMode="numeric" autoComplete="one-time-code" value={code} maxLength={6} disabled={busy} onChange={e=>setCode(e.target.value.replace(/\D/g,''))} className="block rounded border p-2"/></label>
   <button type="button" disabled={busy||!accepted||!/^\d{6}$/.test(code)} onClick={()=>void sign()} className="rounded-lg bg-slate-900 px-4 py-2 text-white disabled:opacity-50">Firmar y publicar</button></>}
  </div>}
  {message&&<p role="status" className="text-sm">{message}</p>}
  {url&&<a href={url} target="_blank" rel="noopener noreferrer" className="underline">Consultar política publicada</a>}
  <div className="space-y-2 border-t pt-3"><h4 className="font-semibold">Recepción pública de consignaciones</h4><p className="text-sm">Habilita la recepción solo después de firmar y publicar tu política. Puedes deshabilitarla cuando lo necesites.</p><div className="flex flex-wrap gap-2"><button type="button" disabled={busy||!(url||list.some(item=>item.published_url))} onClick={()=>void setIntake(true)} className="rounded-lg border px-3 py-2 disabled:opacity-50">Habilitar consignaciones</button><button type="button" disabled={busy} onClick={()=>void setIntake(false)} className="rounded-lg border px-3 py-2">Deshabilitar consignaciones</button></div>{intakeNotice&&<p role="status" className="text-sm">{intakeNotice}</p>}</div>
 </section>;
}
