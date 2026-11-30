import {useState,useEffect} from 'react';
import {supabase} from '../../lib/supabase';
import {PolicyMfaEnrollment} from '../../components/PolicyMfaEnrollment';
interface Request {request_id:string;actor_user_id:string;draft_text:string;draft_sha256:string;created_at:string;document_id:string|null;external_upload_count:number}
export function AgencyPolicyReview({organizationId}:{organizationId:string}){
 const [needsMfa,setNeedsMfa]=useState(false);
 const [rows,setRows]=useState<Request[]>([]),[selected,setSelected]=useState<Request|null>(null),[finalText,setFinalText]=useState(''),[review,setReview]=useState(''),[representation,setRepresentation]=useState(''),[confirmed,setConfirmed]=useState(false),[code,setCode]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 async function refresh(){
  setBusy(true);setNotice('');
  try{const {data,error}=await supabase.rpc('list_agency_policy_review_requests',{target_org:organizationId});if(error||!Array.isArray(data))throw Error('No se pudo consultar la revisión de políticas.');setRows(data);}
  catch(e){setNotice(e instanceof Error?e.message:'No disponible.');}finally{setBusy(false);}
 }
 useEffect(()=>{void refresh();},[organizationId]);
 async function approve(){
  if(busy||!selected||!confirmed||!/^\d{6}$/.test(code))return;
  setBusy(true);setNotice('');
  try{
   const {data,error}=await supabase.auth.mfa.listFactors();
   if(error)throw Error('No fue posible consultar los autenticadores.');
   if(!data.totp.some(f=>f.status==='verified')){setNeedsMfa(true);throw Error('Configura tu autenticador y vuelve a confirmar la revisión.');}
   const factor=data.totp.find(f=>f.status==='verified')!;
   const {error:mfaError}=await supabase.auth.mfa.challengeAndVerify({factorId:factor.id,code});
   setCode('');
   if(mfaError)throw Error('Código inválido. No se aprobó la revisión.');
   const {data:id,error:reviewError}=await supabase.rpc('review_agency_policy_for_signature',{target_org:organizationId,target_request:selected.request_id,expected_draft_sha:selected.draft_sha256,final_text:finalText,review_reference:review,representation_reference:representation,confirmed:true});
   if(reviewError||typeof id!=='string')throw Error('Revisión no registrada. Verifica el texto final, identidad y referencias. No se ha firmado ni publicado.');
   setRows(old=>old.map(q=>q.request_id===selected.request_id?{...q,document_id:id}:q));setSelected(null);setConfirmed(false);setNotice('Documento revisado disponible para la firma del representante. No se ha publicado.');
  }catch(e){setNotice(e instanceof Error?e.message:'No disponible.');}finally{setBusy(false);}
 }
 return <section className="mt-6 rounded-xl border bg-white p-4 space-y-3"><h2 className="text-lg font-semibold">Revisión de políticas de esta inmobiliaria</h2><p className="text-sm">Verifica fuera del sistema los soportes auténticos de identidad y representación y revisa el contenido legal. No apruebes datos ficticios. La revisión no equivale a la firma de la inmobiliaria.</p>
 <button type="button" disabled={busy} onClick={()=>void refresh()} className="rounded border px-3 py-2">Actualizar solicitudes</button>
 {rows.map(q=><div key={q.request_id} className="flex flex-wrap gap-2 items-center border-b py-2 text-sm"><span>{new Date(q.created_at).toLocaleString('es-CO')} · {q.document_id?'Revisado':'Pendiente'}</span><span>PDF recibidos: {q.external_upload_count}</span><button type="button" disabled={busy||Boolean(q.document_id)} onClick={()=>{setSelected(q);setFinalText('');setReview('');setRepresentation('');setConfirmed(false);setCode('');}} className="underline">Revisar solicitud</button></div>)}
 {selected&&<div className="space-y-3"><p className="text-xs break-all">Solicitante: {selected.actor_user_id} · SHA-256: {selected.draft_sha256}</p><pre className="max-h-80 overflow-auto whitespace-pre-wrap rounded border p-3 text-sm">{selected.draft_text}</pre><label className="block text-sm">Texto final revisado (sin marcas de borrador)<textarea value={finalText} disabled={busy} onChange={e=>{setFinalText(e.target.value);setConfirmed(false);}} rows={12} className="block w-full rounded border p-2"/></label><label className="block text-sm">Referencia de revisión jurídica<input value={review} maxLength={200} disabled={busy} onChange={e=>{setReview(e.target.value);setConfirmed(false);}} className="block w-full rounded border p-2"/></label><label className="block text-sm">Referencia de verificación de representación<input value={representation} maxLength={200} disabled={busy} onChange={e=>{setRepresentation(e.target.value);setConfirmed(false);}} className="block w-full rounded border p-2"/></label><label className="flex gap-2 text-sm"><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/>Confirmo que verifiqué los soportes auténticos, la representación y el contenido final. No firmo por el titular.</label><label className="block text-sm">Código de mi autenticador<input value={code} inputMode="numeric" autoComplete="one-time-code" maxLength={6} disabled={busy} onChange={e=>setCode(e.target.value.replace(/\D/g,''))} className="block rounded border p-2"/></label><button type="button" disabled={busy||!confirmed||finalText.length<1000||review.trim().length<5||representation.trim().length<5||!/^\d{6}$/.test(code)} onClick={()=>void approve()} className="rounded bg-slate-900 text-white px-4 py-2 disabled:opacity-50">Aprobar revisión para firma del titular</button></div>}
 {needsMfa&&<PolicyMfaEnrollment onEnabled={()=>{setNeedsMfa(false);setCode('');setConfirmed(false);setNotice('Autenticador habilitado. Revisa y confirma de nuevo.');}}/>}
 {notice&&<p role="status" className="text-sm">{notice}</p>}</section>;
}
