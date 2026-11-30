import React,{useId,useState} from 'react';
import type { Property } from '../data/properties';
import type { TenantBrandingState } from '../core/use-tenant-branding';
import { CatalogLocationFilter } from './CatalogLocationFilter';
import { EMPTY_ZONE, rentalSimulation, mortgageSimulation, neighborhoodOptions, listingReference, valueSimulation, type Zone } from '../core/public-simulator';
interface PatrimonialSimulatorProps {
 onRequestDiagnostic:(summaryText:string)=>void;
 allowInquiry?:boolean;
 branding:Pick<TenantBrandingState,'companyName'|'locale'|'currency'|'country'>;
 properties?:readonly Property[];
 catalogComplete?:boolean;
}
type Tab='administracion'|'hipoteca'|'valuacion';
const field='block w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm';
function NumberField({label,value,onChange,min=0,max=1e12,step='any'}:{label:string;value:string;onChange:(v:string)=>void;min?:number;max?:number;step?:number|'any'}){
 return <label className="block text-sm font-medium">{label}<input className={field} type="number" inputMode="decimal" min={min} max={max} step={step} value={value} onChange={e=>onChange(e.target.value)}/></label>;
}
function LocationFields({country,properties,zone,onChange}:{country:string;properties:readonly Property[];zone:Zone;onChange:(v:Zone)=>void}){
 const id=useId();
 const names=neighborhoodOptions(properties,country,zone);
 return <div className="space-y-2"><p className="text-sm font-medium">Ubicación del inmueble</p>
 <CatalogLocationFilter countryCode={country} value={zone} onChange={selection=>onChange({...selection,neighborhood:''})}/>
 <label className="block text-sm font-medium">Barrio, sector o vereda<input className={field} list={id} maxLength={120} disabled={!zone.region||!zone.locality} value={zone.neighborhood} onChange={e=>onChange({...zone,neighborhood:e.target.value})} placeholder="Escribe o selecciona el sector"/></label>
 <datalist id={id}>{names.map(name=><option key={name} value={name}/>)}</datalist>
 <p className="text-xs text-slate-600">Los departamentos y municipios de Colombia usan el catálogo DIVIPOLA del DANE. Los barrios sugeridos provienen de publicaciones de esta inmobiliaria; puedes escribir otro barrio o vereda. No es un censo nacional de barrios.</p></div>;
}
const n=(v:string)=>v.trim()===''?NaN:Number(v);
export const PatrimonialSimulator:React.FC<PatrimonialSimulatorProps>=({branding,onRequestDiagnostic,allowInquiry=true,properties=[],catalogComplete=false})=>{
 const [tab,setTab]=useState<Tab>('administracion');
 const [rent,setRent]=useState(''),[fee,setFee]=useState('10'),[reserve,setReserve]=useState('0'),[vacancy,setVacancy]=useState('0'),[expenses,setExpenses]=useState('0');
 const [price,setPrice]=useState(''),[down,setDown]=useState('30'),[rate,setRate]=useState(''),[years,setYears]=useState('15'),[closing,setClosing]=useState('0'),[growth,setGrowth]=useState('0');
 const [mortgageZone,setMortgageZone]=useState<Zone>(EMPTY_ZONE),[zone,setZone]=useState<Zone>(EMPTY_ZONE);
 const [category,setCategory]=useState<Property['category']>('Residencial'),[area,setArea]=useState(''),[unit,setUnit]=useState('');
 const [referenceUsed,setReferenceUsed]=useState<number|null>(null);
 const country=branding.country||'CO',currency=branding.currency||'COP';
 const money=(v:number)=>new Intl.NumberFormat(branding.locale||'es-CO',{style:'currency',currency,maximumFractionDigits:0}).format(v);
 const location=(z:Zone)=>[z.region,z.locality,z.neighborhood.trim()].filter(Boolean).join(' / ');
 const admin=rentalSimulation(n(rent),n(fee),n(reserve),n(vacancy),n(expenses));
 const mortgage=mortgageSimulation(n(price),n(down),n(rate),n(years),n(closing),n(growth));
 const reference=listingReference(properties,catalogComplete,country,currency,zone,category);
 const validLocation=Boolean(zone.region&&zone.locality&&zone.neighborhood.trim());
 const valuation=validLocation&&(referenceUsed===null||reference?.median===referenceUsed)?valueSimulation(n(area),n(unit)):null;
 const clearUnit=()=>{setUnit('');setReferenceUsed(null);};
 const results=(items:Array<[string,number]>)=><dl className="space-y-3 text-sm">{items.map(([label,value])=><div key={label} className="flex flex-wrap justify-between gap-2 border-b pb-2"><dt>{label}</dt><dd className="font-semibold tabular-nums">{money(value)}</dd></div>)}</dl>;
 const inquiry=(message:string,label:string)=>allowInquiry&&<button type="button" className="mt-6 rounded-lg px-4 py-3 bg-[#0F2942] text-white text-sm" onClick={()=>onRequestDiagnostic(message)}>{label}</button>;
 return <section id="calculadora" className="py-20 border-t bg-white"><div className="max-w-[1200px] mx-auto px-6">
 <p className="text-xs text-slate-500">Herramienta financiera y patrimonial · {country} · {currency}</p>
 <h2 className="text-3xl md:text-4xl font-semibold my-4">Simulador de Administración, Crédito y Valor Comercial</h2>
 <div role="tablist" aria-label="Modos de simulación patrimonial" className="flex flex-wrap gap-2 mb-6">{([['administracion','Administración de Renta'],['hipoteca','Hipoteca y Plusvalía 5 Años'],['valuacion','Estimador de Valor por Zona']] as const).map(([key,label])=><button key={key} type="button" role="tab" aria-selected={tab===key} onClick={()=>setTab(key)} className={'rounded-lg border px-4 py-2 text-sm '+(tab===key?'bg-[#0F2942] text-white':'bg-white')}>{label}</button>)}</div>
 <p className="mb-4 text-sm text-slate-600">Simulaciones orientativas de {branding.companyName||'la inmobiliaria'}. Los supuestos son editables; no constituyen oferta contractual, aprobación de crédito ni avalúo certificado.</p>
 <div className="grid grid-cols-1 lg:grid-cols-2 border rounded-xl overflow-hidden">
 {tab==='administracion'&&<><div role="tabpanel" className="p-6 space-y-4 bg-stone-50"><h3 className="text-lg font-semibold">Flujo neto de arrendamiento</h3>
 <NumberField label={'Canon mensual ('+currency+')'} value={rent} onChange={setRent} min={1}/>
 <div className="grid sm:grid-cols-2 gap-3"><NumberField label="Honorarios de administración (%)" value={fee} onChange={setFee} max={100}/><NumberField label="Reserva para mantenimiento (%)" value={reserve} onChange={setReserve} max={100}/><NumberField label="Meses de vacancia al año" value={vacancy} onChange={setVacancy} max={12}/><NumberField label={'Otros gastos mensuales ('+currency+')'} value={expenses} onChange={setExpenses}/></div>
 <p className="text-xs">El 10% inicial es solo un supuesto editable, no una tarifa de la inmobiliaria. Incluye impuestos y otros cargos en gastos si corresponden.</p></div>
 <div className="p-6"><h3 className="font-semibold mb-4">Proyección para el propietario</h3>{admin?<>{results([['Honorarios por mes ocupado',admin.monthlyFee],['Reserva por mes ocupado',admin.monthlyReserve],['Neto de un mes ocupado',admin.netMonthly],['Neto anual proyectado',admin.netAnnual]])}{inquiry('Consulta de administración: canon '+money(n(rent))+'; neto anual orientativo '+money(admin.netAnnual),'Consultar propuesta de administración')}</>:<p role="status">Ingresa un canon válido y verifica que los porcentajes sumen máximo 100%.</p>}</div></>}
 {tab==='hipoteca'&&<><div role="tabpanel" className="p-6 space-y-4 bg-stone-50"><h3 className="text-lg font-semibold">Crédito hipotecario y proyección a cinco años</h3>
 <LocationFields country={country} properties={properties} zone={mortgageZone} onChange={setMortgageZone}/>
 <NumberField label={'Valor del inmueble ('+currency+')'} value={price} onChange={setPrice} min={1}/>
 <div className="grid sm:grid-cols-2 gap-3"><NumberField label="Cuota inicial (%)" value={down} onChange={setDown} max={100}/><NumberField label="Tasa efectiva anual del crédito (%)" value={rate} onChange={setRate} max={100}/><NumberField label="Plazo (años)" value={years} onChange={setYears} min={1} max={40} step={1}/><NumberField label="Gastos de cierre estimados (%)" value={closing} onChange={setClosing} max={100}/><NumberField label="Valorización anual supuesta (%)" value={growth} onChange={setGrowth} min={-99} max={100}/></div>
 <p className="text-xs">Ingresa la tasa EA de tu banco y los gastos de la cotización. El 0% inicial de valorización y gastos no representa una tasa histórica ni una cotización. Cuota fija en moneda, sin seguros, UVR ni cargos adicionales.</p></div>
 <div className="p-6"><h3 className="font-semibold mb-4">Desglose financiero y escenario de valorización</h3>{mortgage?<>{results([['Cuota inicial',mortgage.down],['Monto financiado',mortgage.principal],['Cuota mensual estimada',mortgage.payment],['Gastos de cierre supuestos',mortgage.closing],['Valor proyectado a cinco años',mortgage.projected],['Variación estimada del valor',mortgage.gain]])}{inquiry('Consulta hipotecaria '+location(mortgageZone)+': valor '+money(n(price))+'; tasa EA supuesta '+rate+'%; plazo '+years+' años.','Consultar crédito con la inmobiliaria')}</>:<p role="status">Ingresa valor, tasa EA y demás supuestos válidos.</p>}</div></>}
 {tab==='valuacion'&&<><div role="tabpanel" className="p-6 space-y-4 bg-stone-50"><h3 className="text-lg font-semibold">Estimación comercial por metro cuadrado</h3>
 <LocationFields country={country} properties={properties} zone={zone} onChange={z=>{setZone(z);clearUnit();}}/>
 <label className="block text-sm font-medium">Tipo de inmueble<select className={field} value={category} onChange={e=>{setCategory(e.target.value as Property['category']);clearUnit();}}><option value="Residencial">Casa</option><option value="Departamento">Apartamento</option><option value="Comercial y Terreno">Comercial / terreno</option></select></label>
 <NumberField label="Área comparable (m²)" value={area} onChange={setArea} min={1} max={1e7}/>
 <NumberField label={'Precio de referencia por m² ('+currency+')'} value={unit} onChange={v=>{setUnit(v);setReferenceUsed(null);}} min={1}/>
 {reference?<div className="border rounded-lg p-3 text-sm"><p>{reference.count} ofertas de venta publicadas de la misma zona y categoría. Mediana de precios pedidos por m² construido: {money(reference.median)}. No son ventas cerradas ni un promedio de mercado.</p><button type="button" className="underline mt-2" onClick={()=>{setReferenceUsed(reference.median);setUnit(String(reference.median));}}>Usar referencia de publicaciones</button></div>:<p role="status" className="text-sm">No hay una muestra suficiente de ofertas comparables verificadas en este catálogo. Puedes introducir una referencia por m² obtenida por tu cuenta o consultar a la inmobiliaria.</p>}
 <p className="text-xs">Usa el área y precio por m² de la misma clase de superficie (construida para casas/apartamentos; terreno para lotes). El estado de conservación debe estar reflejado en tu precio de referencia. No se aplican ajustes automáticos sin respaldo.</p></div>
 <div className="p-6"><h3 className="font-semibold mb-4">Estimación orientativa · {location(zone)||'Selecciona ubicación'}</h3>{valuation!==null?results([['Valor estimado según referencia',valuation]]):<p role="status">Selecciona departamento, municipio y barrio o vereda; ingresa área y precio por m². No se inventarán precios de mercado.</p>}
 {inquiry('Consulta de valoración '+location(zone)+' · '+category+(valuation===null?' · sin valor de referencia':' · estimación '+money(valuation)),'Consultar valoración con la inmobiliaria')}</div></>}
 </div></div></section>;
};
