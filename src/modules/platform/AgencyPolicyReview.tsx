import {useState,useEffect} from 'react';
import {supabase} from '../../lib/supabase';
import {PolicyMfaEnrollment} from '../../components/PolicyMfaEnrollment';
interface ReviewFile {upload_id:string;storage_path:string;received_at:string}
interface Request {request_id:string;actor_user_id:string;draft_text:string;draft_sha256:string;created_at:string;document_id:string|null;external_upload_count:number}
export function AgencyPolicyReview({organizationId}:{organizationId:string}){
 const [needsMfa,setNeedsMfa]=useState(false);
 const [files,setFiles]=useState<ReviewFile[]>([]);
 const [fileNotice,setFileNotice]=useState('');
 const [downloaded,setDownloaded]=useState<{id:string;sha:string}|null>(null),[signatureRef,setSignatureRef]=useState(''),[externalMode,setExternalMode]=useState(false);
 const [rows,setRows]=useState<Request[]>([]),[selected,setSelected]=useState<Request|null>(null),[finalText,setFinalText]=useState(''),[review,setReview]=useState(''),[representation,setRepresentation]=useState(''),[confirmed,setConfirmed]=useState(false),[code,setCode]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 async function refresh(){
  setBusy(true);setNotice('');
  try{const {data,error}=await supabase.rpc('list_agency_policy_review_requests',{target_org:organizationId});if(error||!Array.isArray(data))throw Error('No se pudo consultar la revisión de políticas.');setRows(data);}
  catch(e){setNotice(e instanceof Error?e.message:'No disponible.');}finally{setBusy(false);}
 }
 useEffect(()=>{void refresh();},[organizationId]);
 async function listFiles(q:Request){
  setBusy(true);setFiles([]);setFileNotice('');setDownloaded(null);setSignatureRef('');setExternalMode(false);
  try{
   const {data,error}=await supabase.rpc('list_agency_policy_external_review_files',{target_org:organizationId,target_request:q.request_id});
   if(error||!Array.isArray(data))throw Error('No se pudieron consultar los archivos privados.');
   setFiles(data);if(!data.length)setFileNotice('No hay archivos disponibles para revisión independiente.');
  }catch(e){setFileNotice(e instanceof Error?e.message:'No disponible.');}finally{setBusy(false);}
 }
 async function download(file:ReviewFile){
  if(busy)return;setBusy(true);setFileNotice('');setDownloaded(null);setConfirmed(false);
  try{
   if(!file.storage_path.startsWith(organizationId+'/'))throw Error('Archivo fuera de la inmobiliaria seleccionada.');
   const {data,error}=await supabase.storage.from('jco-policy-evidence-private').download(file.storage_path);
   if(error||!data||data.size>10485760||data.size<5)throw Error('No se pudo descargar el archivo privado.');
   const header=await data.slice(0,5).text();
   if(header!=='%PDF-')throw Error('El archivo recibido no tiene una cabecera PDF válida.');
   const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await data.arrayBuffer()))).map(x=>x.toString(16).padStart(2,'0')).join('');
   // Force download, never embed an untrusted PDF or expose a public/signed URL.
   const url=URL.createObjectURL(new Blob([data],{type:'application/octet-stream'}));
   const link=document.createElement('a');link.href=url;link.download='evidencia-privada-'+file.upload_id+'.pdf';
   document.body.appendChild(link);try{link.click();}finally{link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
   setDownloaded({id:file.upload_id,sha:digest});
   setFileNotice('SHA-256 del archivo descargado: '+digest+'. Verifica firma y contenido en un entorno seguro. La descarga no aprueba el documento.');
  }catch(e){setFileNotice(e instanceof Error?e.message:'Descarga no disponible.');}finally{setBusy(false);}
 }
 async function approve(){
  if(busy||!selected||!confirmed||!/^\d{6}$/.test(code)||externalMode&&(!downloaded||signatureRef.trim().length<5))return;
  setBusy(true);setNotice('');
  try{
   const {data,error}=await supabase.auth.mfa.listFactors();
   if(error)throw Error('No fue posible consultar los autenticadores.');
   if(!data.totp.some(f=>f.status==='verified')){setNeedsMfa(true);throw Error('Configura tu autenticador y vuelve a confirmar la revisión.');}
   const factor=data.totp.find(f=>f.status==='verified')!;
   const {error:mfaError}=await supabase.auth.mfa.challengeAndVerify({factorId:factor.id,code});
   setCode('');
   if(mfaError)throw Error('Código inválido. No se aprobó la revisión.');
   const args={target_org:organizationId,target_request:selected.request_id,expected_draft_sha:selected.draft_sha256,final_text:finalText,review_reference:review,representation_reference:representation,confirmed:true};
   const {data:id,error:reviewError}=externalMode&&downloaded
    ?await supabase.rpc('review_agency_external_pdf',{...args,target_upload:downloaded.id,pdf_sha:downloaded.sha,signature_reference:signatureRef})
    :await supabase.rpc('review_agency_policy_for_signature',args);
   if(reviewError||typeof id!=='string')throw Error('Revisión no registrada. Verifica el texto final, identidad y referencias. No se ha firmado ni publicado.');
   setRows(old=>old.map(q=>q.request_id===selected.request_id?{...q,document_id:id}:q));setSelected(null);setConfirmed(false);setNotice(externalMode?'PDF externo revisado. El titular debe confirmar el texto público y autorizar su publicación.':'Documento revisado disponible para la firma del representante. No se ha publicado.');
  }catch(e){setNotice(e instanceof Error?e.message:'No disponible.');}finally{setBusy(false);}
 }
 return <section className="mt-6 rounded-xl border bg-white p-4 space-y-3"><h2 className="text-lg font-semibold">Revisión de políticas de esta inmobiliaria</h2><p className="text-sm">Verifica fuera del sistema los soportes auténticos de identidad y representación y revisa el contenido legal. No apruebes datos ficticios. La revisión no equivale a la firma de la inmobiliaria.</p>
 <button type="button" disabled={busy} onClick={()=>void refresh()} className="rounded border px-3 py-2">Actualizar solicitudes</button>
 {rows.map(q=><div key={q.request_id} className="flex flex-wrap gap-2 items-center border-b py-2 text-sm"><span>{new Date(q.created_at).toLocaleString('es-CO')} · {q.document_id?'Revisado':'Pendiente'}</span><span>PDF recibidos: {q.external_upload_count}</span><button type="button" disabled={busy||Boolean(q.document_id)} onClick={()=>{setSelected(q);void listFiles(q);setFinalText('');setReview('');setRepresentation('');setConfirmed(false);setCode('');}} className="underline">Revisar solicitud</button></div>)}
 {selected&&<div className="space-y-3"><div className="rounded border p-3 space-y-2"><h3 className="font-semibold">PDF externos recibidos</h3>{files.map(file=><button key={file.upload_id} type="button" disabled={busy} onClick={()=>void download(file)} className="block underline text-sm">Descargar evidencia privada · {file.upload_id}</button>)}{fileNotice&&<p role="status" className="text-xs break-all">{fileNotice}</p>}<p className="text-xs">La descarga y el hash no validan una firma. Comprueba el original, identidad, representación, autenticidad de firma y coincidencia del texto público, sin divulgar firmas ni anexos privados.</p>{downloaded&&<><label className="flex gap-2 text-sm"><input type="checkbox" checked={externalMode} disabled={busy} onChange={e=>{setExternalMode(e.target.checked);setConfirmed(false);}}/>Revisar mediante firma externa ya efectuada</label>{externalMode&&<label className="block text-sm">Referencia de verificación auténtica de firma externa<input className="block w-full rounded border p-2" value={signatureRef} maxLength={200} disabled={busy} onChange={e=>{setSignatureRef(e.target.value);setConfirmed(false);}}/></label>}</>}</div><p className="text-xs break-all">Solicitante: {selected.actor_user_id} · SHA-256: {selected.draft_sha256}</p><pre className="max-h-80 overflow-auto whitespace-pre-wrap rounded border p-3 text-sm">{selected.draft_text}</pre><label className="block text-sm">Texto final revisado (sin marcas de borrador)<textarea value={finalText} disabled={busy} onChange={e=>{setFinalText(e.target.value);setConfirmed(false);}} rows={12} className="block w-full rounded border p-2"/></label><label className="block text-sm">Referencia de revisión jurídica<input value={review} maxLength={200} disabled={busy} onChange={e=>{setReview(e.target.value);setConfirmed(false);}} className="block w-full rounded border p-2"/></label><label className="block text-sm">Referencia de verificación de representación<input value={representation} maxLength={200} disabled={busy} onChange={e=>{setRepresentation(e.target.value);setConfirmed(false);}} className="block w-full rounded border p-2"/></label><label className="flex gap-2 text-sm"><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/>Confirmo que verifiqué los soportes auténticos, la representación y el contenido final. No firmo por el titular.</label><label className="block text-sm">Código de mi autenticador<input value={code} inputMode="numeric" autoComplete="one-time-code" maxLength={6} disabled={busy} onChange={e=>setCode(e.target.value.replace(/\D/g,''))} className="block rounded border p-2"/></label><button type="button" disabled={busy||!confirmed||finalText.length<1000||review.trim().length<5||representation.trim().length<5||!/^\d{6}$/.test(code)||externalMode&&(!downloaded||signatureRef.trim().length<5)} onClick={()=>void approve()} className="rounded bg-slate-900 text-white px-4 py-2 disabled:opacity-50">{externalMode?'Aprobar revisión del PDF firmado':'Aprobar revisión para firma del titular'}</button></div>}
 {needsMfa&&<PolicyMfaEnrollment onEnabled={()=>{setNeedsMfa(false);setCode('');setConfirmed(false);setNotice('Autenticador habilitado. Revisa y confirma de nuevo.');}}/>}
 {notice&&<p role="status" className="text-sm">{notice}</p>}</section>;
}
