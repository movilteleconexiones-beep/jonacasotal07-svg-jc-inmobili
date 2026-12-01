import {useState,useRef,useEffect} from 'react';
import {supabase} from '../lib/supabase';
import {useAuth} from '../core/auth-context';

interface Enrollment {id:string;qr:string;secret:string}
function EnrollmentForm({userId,onEnabled}:{userId:string;onEnabled:()=>void}){
 const [pending,setPending]=useState<Enrollment|null>(null),[code,setCode]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 const running=useRef(false),live=useRef(true);
 useEffect(()=>{live.current=true;return()=>{live.current=false;}},[]);
 async function currentUser(){
  const {data,error}=await supabase.auth.getUser();
  if(error||data.user?.id!==userId)throw Error('La sesión cambió. Inicia sesión nuevamente.');
 }
 async function run(work:()=>Promise<void>){
  if(running.current)return;running.current=true;setBusy(true);setNotice('');
  try{await currentUser();await work();}catch(e){if(live.current)setNotice(e instanceof Error?e.message:'No fue posible configurar el autenticador.');}
  finally{running.current=false;if(live.current)setBusy(false);}
 }
 function start(){void run(async()=>{
  const {data:existing,error:existingError}=await supabase.auth.mfa.listFactors();
  if(existingError)throw Error('No fue posible consultar tus autenticadores.');
  if(existing.totp.some(f=>f.status==='verified')){if(live.current)onEnabled();return;}
  // No secret is sent to third parties, persisted in browser storage or logged.
  const {data,error}=await supabase.auth.mfa.enroll({factorType:'totp',issuer:'Sistema Inmobiliario JCO',friendlyName:'INMOJCO '+new Date().toISOString()});
  if(error||!data)throw Error('No fue posible crear el autenticador. Si hay un registro incompleto, solicita soporte para recuperarlo.');
  await currentUser();
  if(!live.current)return;
  const qr=data.totp.qr_code;
  if(!qr.startsWith('data:image/svg+xml;')||!data.totp.secret)throw Error('No fue posible mostrar el QR. Solicita soporte.');
  setPending({id:data.id,qr,secret:data.totp.secret});setCode('');
 });}
 function verify(){void run(async()=>{
  if(!pending||!/^\d{6}$/.test(code))return;
  const {error}=await supabase.auth.mfa.challengeAndVerify({factorId:pending.id,code});
  if(error)throw Error('Código incorrecto o vencido. Ingresa un código nuevo.');
  await currentUser();
  if(!live.current)return;
  setPending(null);setCode('');setNotice('Autenticador habilitado.');onEnabled();
 });}
 function cancel(){void run(async()=>{
  if(!pending)return;
  // Never remove an existing verified factor. Cancel only this unverified enrollment.
  const {data,error}=await supabase.auth.mfa.listFactors();
  if(error)throw Error('No se pudo consultar el estado del autenticador.');
  const item=data.all.find(f=>f.id===pending.id);
  if(item?.status==='verified'){if(live.current){setPending(null);setCode('');onEnabled();}return;}
  if(item){const {error:removeError}=await supabase.auth.mfa.unenroll({factorId:pending.id});if(removeError)throw Error('No se pudo cancelar el registro. Inténtalo de nuevo.');}
  if(live.current){setPending(null);setCode('');}
 });}
 return <div className="space-y-3 rounded-lg border p-3">
 <h4 className="font-semibold">Configurar autenticador de seguridad</h4><p className="text-sm">Escanea el QR desde Google Authenticator, Microsoft Authenticator u otra aplicación TOTP, no desde la cámara normal. Este autenticador protege tu cuenta y las firmas. No compartas el QR, la clave ni los códigos. Al verificarlo, Supabase cerrará las demás sesiones de tu cuenta.</p>
 {!pending?<button type="button" disabled={busy} onClick={start} className="rounded border px-3 py-2">Configurar autenticador</button>:<>
 <img src={pending.qr} alt="QR privado para tu aplicación autenticadora" className="h-48 w-48 bg-white"/>
 <details><summary className="text-sm">Ingresar clave manualmente en mi aplicación</summary><p className="break-all font-mono text-sm">{pending.secret}</p></details>
 <label className="block text-sm">Código de seis dígitos<input value={code} inputMode="numeric" autoComplete="one-time-code" maxLength={6} disabled={busy} onChange={e=>setCode(e.target.value.replace(/\D/g,''))} className="block rounded border p-2"/></label>
 <div className="flex flex-wrap gap-2"><button type="button" disabled={busy||!/^\d{6}$/.test(code)} onClick={verify} className="rounded bg-slate-900 text-white px-3 py-2 disabled:opacity-50">Verificar autenticador</button><button type="button" disabled={busy} onClick={cancel} className="rounded border px-3 py-2">Cancelar configuración</button></div></>}
 {notice&&<p role="status" className="text-sm">{notice}</p>}</div>;
}
export function PolicyMfaEnrollment({onEnabled}:{onEnabled:()=>void}){
 const {user}=useAuth();
 return user?<EnrollmentForm key={user.id} userId={user.id} onEnabled={onEnabled}/>:null;
}
