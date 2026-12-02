import { useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Building2, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { normalizeTenantSlug, tenantPrivatePath } from '../core/tenant-links';

export function OrganizationRegistration() {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const cleanName = name.trim();
    if (cleanName.length < 2 || cleanName.length > 160) return;
    setBusy(true);
    setError('');
    try {
      const {data,error: failure}=await supabase.rpc('register_my_first_agency',{agency_name:cleanName});
      if(failure || typeof data?.slug !== 'string') {
        setError('No fue posible registrar la inmobiliaria. Confirma tu correo o actualiza tus accesos si ya la registraste.');
        return;
      }
      window.location.assign(tenantPrivatePath(data.slug));
    } catch {
      setError('No fue posible completar el registro. Intenta nuevamente.');
    } finally {
      setBusy(false);
    }
  }
  return <>
    <button type="button" onClick={() => setOpen(true)} className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800">Crear mi inmobiliaria</button>
    {open && createPortal(
      <div role="presentation" className="fixed inset-0 z-[10000] grid place-items-center bg-slate-950/60 p-4">
        <section role="dialog" aria-modal="true" aria-labelledby="create-tenant-title" className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-2"><Building2 aria-hidden="true" className="h-5 w-5"/><h2 id="create-tenant-title" className="text-lg font-semibold text-slate-950">Registrar inmobiliaria</h2></div>
            <button type="button" aria-label="Cerrar" disabled={busy} onClick={()=>setOpen(false)}><X className="h-5 w-5"/></button>
          </div>
          <p className="mt-3 text-sm text-slate-600">Tu enlace se asignará automáticamente. Los módulos se activan después del pago verificado.</p>
          <form onSubmit={e=>void submit(e)} className="mt-5 space-y-4">
            <label className="block text-sm font-medium">Nombre de la inmobiliaria
              <input required minLength={2} maxLength={160} autoComplete="organization" value={name} onChange={e=>setName(e.target.value)} className="mt-1 w-full rounded-lg border p-3"/>
            </label>
            <div className="rounded-xl border border-stone-200 bg-stone-50 p-3 text-sm">
              <p className="font-semibold">Enlace exclusivo automático</p>
              {normalizeTenantSlug(name) && <p className="mt-1 break-all text-xs">Nombre sugerido: {normalizeTenantSlug(name)}. El sistema resolverá coincidencias automáticamente.</p>}
            </div>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <button type="submit" disabled={busy} className="w-full rounded-lg bg-slate-900 p-3 font-semibold text-white disabled:opacity-60">{busy?'Registrando…':'Continuar a planes y pago'}</button>
          </form>
        </section>
      </div>,document.body)}
  </>;
}
