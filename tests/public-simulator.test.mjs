import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {rentalSimulation,mortgageSimulation,listingReference,neighborhoodOptions,valueSimulation} from '../src/core/public-simulator.ts';
const z={region:'Antioquia',locality:'Guarne',neighborhood:'Centro'};
const p={countryCode:'CO',region:'Antioquia',city:'Guarne',municipality:'Guarne, Antioquia',neighborhood:'Centro',currency:'COP',operation:'Venta',category:'Residencial',constructionAreaM2:100};
test('COP rent arithmetic, vacancy and invalid assumptions',()=>{
 const a=rentalSimulation(4800000,10,3.5,0,0);
 assert.equal(a.netAnnual,49824000);assert.equal(a.netMonthly,4152000);
 assert.equal(rentalSimulation(1000000,10,0,2,50000).netAnnual,8400000);
 assert.equal(rentalSimulation(100,70,40,0,0),null);
 assert.equal(rentalSimulation(NaN,10,0,0,0),null);
});
test('effective annual rate, zero interest, negative growth, no implicit zone rates',()=>{
 const a=mortgageSimulation(300000000,30,12,15,2,0);
 const i=Math.pow(1.12,1/12)-1;
 assert.ok(Math.abs(a.payment-210000000*i/(1-Math.pow(1+i,-180)))<0.01);
 assert.equal(a.projected,300000000);assert.equal(a.closing,6000000);
 assert.equal(mortgageSimulation(120000000,0,0,10,0,0).payment,1000000);
 assert.ok(mortgageSimulation(300000000,30,12,15,0,-5).gain<0);
 assert.equal(mortgageSimulation(300000000,30,NaN,15,0,0),null);
});
test('only exact same tenant-supplied public locality, neighborhood, currency, category, sales; no fabricated fallback',()=>{
 const rows=[{...p,id:'1',priceCOP:300000000},{...p,id:'2',priceCOP:400000000},{...p,id:'3',priceCOP:500000000},{...p,id:'4',priceCOP:900000000,city:'Medellín'},{...p,id:'5',priceCOP:1,currency:'MXN'},{...p,id:'6',priceCOP:1,operation:'Renta'},{...p,id:'7',priceCOP:1,neighborhood:'Otro'},{...p,id:'8',priceCOP:1,countryCode:'MX'}];
 assert.deepEqual(listingReference(rows,true,'CO','COP',z,'Residencial'),{count:3,median:4000000});
 assert.equal(listingReference(rows,false,'CO','COP',z,'Residencial'),null);
 assert.equal(listingReference(rows.slice(0,2),true,'CO','COP',z,'Residencial'),null);
 assert.equal(listingReference(rows,true,'CO','COP',{...z,neighborhood:'No registrado'},'Residencial'),null);
 assert.equal(listingReference(rows,true,'CO','COP',z,'Comercial y Terreno'),null);
 assert.deepEqual(neighborhoodOptions(rows,'CO',z),['Centro','Otro']);
 assert.equal(valueSimulation(100,4000000),400000000);
 assert.equal(valueSimulation(100,NaN),null);
});
test('public portal reuses geographic catalog and scoped real listings without demo constants',()=>{
 const ui=readFileSync(new URL('../src/components/PatrimonialSimulator.tsx',import.meta.url),'utf8');
 const app=readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8');
 assert.match(ui,/CatalogLocationFilter/);assert.match(ui,/Barrio, sector o vereda/);
 assert.doesNotMatch(ui,/ZONE_VALUATION_BENCHMARKS|avgPricePerM2MXN|ISABI|garantizada/);
 assert.match(app,/properties=\{publicCatalog\.properties\}/);
 assert.match(app,/catalogComplete=\{publicCatalog\.complete && !publicCatalog\.error\}/);
 assert.match(app,/key=\{tenantSlug \|\| "public"\}/);
});
