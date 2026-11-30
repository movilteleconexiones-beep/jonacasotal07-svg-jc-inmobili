import type { Property } from '../data/properties';
import { matchesCatalogLocation, normalizeCatalogText, type CatalogLocationSelection } from './catalog-location';
export type Zone = CatalogLocationSelection & { neighborhood: string };
export const EMPTY_ZONE: Zone={region:'',locality:'',neighborhood:''};
export const validNumber=(v:number,min:number,max:number)=>Number.isFinite(v)&&v>=min&&v<=max;
export function rentalSimulation(rent:number,fee:number,reserve:number,vacantMonths:number,otherMonthly:number){
 if(!validNumber(rent,1,1e12)||!validNumber(fee,0,100)||!validNumber(reserve,0,100)||fee+reserve>100||!validNumber(vacantMonths,0,12)||!validNumber(otherMonthly,0,1e12))return null;
 const monthlyFee=rent*fee/100,monthlyReserve=rent*reserve/100;
 return {monthlyFee,monthlyReserve,netMonthly:rent-monthlyFee-monthlyReserve-otherMonthly,netAnnual:(rent-monthlyFee-monthlyReserve)*(12-vacantMonths)-otherMonthly*12};
}
export function mortgageSimulation(value:number,downPct:number,annualEA:number,years:number,closingPct:number,appreciation:number){
 if(!validNumber(value,1,1e12)||!validNumber(downPct,0,100)||!validNumber(annualEA,0,100)||!validNumber(years,1,40)||!Number.isInteger(years)||!validNumber(closingPct,0,100)||!validNumber(appreciation,-99,100))return null;
 const down=value*downPct/100,principal=value-down,months=years*12;
 const rate=Math.expm1(Math.log1p(annualEA/100)/12);
 const payment=rate===0?principal/months:principal*rate/(-Math.expm1(-months*Math.log1p(rate)));
 const projected=value*Math.pow(1+appreciation/100,5);
 return {down,principal,payment,closing:value*closingPct/100,projected,gain:projected-value};
}
function inZone(p:Property,country:string,zone:Zone){
 return Boolean(zone.region&&zone.locality&&p.countryCode===country&&matchesCatalogLocation(p,country,zone));
}
export function neighborhoodOptions(properties:readonly Property[],country:string,zone:Zone){
 const names=new Map<string,string>();
 for(const p of properties)if(inZone(p,country,zone)&&p.neighborhood?.trim()){
  const key=normalizeCatalogText(p.neighborhood);if(key&&!names.has(key))names.set(key,p.neighborhood.trim());
 }
 return [...names.values()].sort((a,b)=>a.localeCompare(b,'es'));
}
export function listingReference(properties:readonly Property[],complete:boolean,country:string,currency:string,zone:Zone,category:Property['category']){
 // A small listing sample is NOT an appraisal, transaction average or historic index.
 if(!complete||!normalizeCatalogText(zone.neighborhood)||category==='Comercial y Terreno')return null;
 const unique=new Map<string,number>();
 for(const p of properties){
  if(inZone(p,country,zone)&&p.currency===currency&&p.operation==='Venta'&&p.category===category&&normalizeCatalogText(p.neighborhood)===normalizeCatalogText(zone.neighborhood)&&validNumber(p.priceCOP,1,1e12)&&validNumber(p.constructionAreaM2,1,1e7)&&p.id)unique.set(p.id,p.priceCOP/p.constructionAreaM2);
 }
 const values=[...unique.values()].sort((a,b)=>a-b);
 if(values.length<3)return null;
 const m=Math.floor(values.length/2);
 return {count:values.length,median:values.length%2?values[m]:(values[m-1]+values[m])/2};
}
export function valueSimulation(area:number,pricePerM2:number){
 return validNumber(area,1,1e7)&&validNumber(pricePerM2,1,1e12)?area*pricePerM2:null;
}
