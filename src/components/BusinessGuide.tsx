import React, { useState } from 'react';

const activities = {
  services: 'Servicios y consultoría',
  trade: 'Comercio y distribución',
  property: 'Inmobiliaria',
  other: 'Otra actividad',
} as const;

type Activity = keyof typeof activities;

export function BusinessGuide() {
  const [activity, setActivity] = useState<Activity>('services');
  const [need, setNeed] = useState('accounting');
  const realEstate = activity === 'property';
  const solution = realEstate && need === 'both'
    ? ['JCO Integral', 'Gestión inmobiliaria y contabilidad en un solo plan. Integración en desarrollo.']
    : realEstate && need === 'operations'
      ? ['INMOJCO', 'Gestiona inmuebles, clientes, contratos de arriendo y liquidaciones.']
      : ['JCO Contable', activity === 'trade'
        ? 'Consulta tus cuentas por cobrar y por pagar, tesorería y balances. En pruebas.'
        : 'Organiza terceros, comprobantes, cartera y estados financieros. En pruebas.'];

  return (
    <section aria-labelledby="jco-guide" className="bg-[#0F2942] text-white">
      <div className="mx-auto max-w-[1200px] px-6 py-12 grid gap-8 md:grid-cols-2">
        <div>
          <h2 id="jco-guide" className="text-2xl font-bold">JCO – Soluciones Empresariales</h2>
          <p className="mt-2 text-sm text-slate-200">Encuentra el producto adecuado para tu empresa.</p>
          <label className="block mt-6 text-sm">Actividad de la empresa
            <select className="mt-2 block w-full rounded-lg p-3 text-slate-900 bg-white" value={activity}
              onChange={e => {
                const next = e.target.value as Activity;
                setActivity(next);
                setNeed(next === 'property' ? 'operations' : 'accounting');
              }}>
              {Object.entries(activities).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
            </select>
          </label>
          {realEstate && <label className="block mt-4 text-sm">¿Qué necesitas gestionar?
            <select className="mt-2 block w-full rounded-lg p-3 text-slate-900 bg-white" value={need}
              onChange={e => setNeed(e.target.value)}>
              <option value="operations">Operación inmobiliaria</option>
              <option value="accounting">Contabilidad</option>
              <option value="both">Ambas</option>
            </select>
          </label>}
        </div>
        <div className="rounded-xl bg-white p-6 text-slate-900 self-center">
          <div aria-live="polite" aria-atomic="true">
            <h3 className="text-xl font-bold">{solution[0]}</h3>
            <p className="mt-2 text-sm">{solution[1]}</p>
          </div>
          {realEstate && need === 'operations'
            ? <a className="mt-4 inline-block underline font-semibold" href="/acceso">Acceso comercial de INMOJCO</a>
            : <a className="mt-4 inline-block underline font-semibold" href={'mailto:contacto@inmojco.com?subject=' + encodeURIComponent('Consulta sobre ' + solution[0])}>Consultar disponibilidad</a>}
        </div>
      </div>
    </section>
  );
}
