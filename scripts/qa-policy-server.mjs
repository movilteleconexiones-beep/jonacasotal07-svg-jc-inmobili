import express from 'express';
import {createHash,timingSafeEqual} from 'node:crypto';
import {resolve} from 'node:path';
const clone='https://zjgstfgiirgjssnihaam.supabase.co';
const expected=process.env.QA_HTTP_PASSWORD_SHA256;
if(process.env.VITE_SUPABASE_URL!==clone||!process.env.VITE_SUPABASE_PUBLISHABLE_KEY||!expected||! /^[a-f0-9]{64}$/.test(expected))throw new Error('QA only; exact clone and protected access required');
const app=express();app.disable('x-powered-by');
app.use((req,res,next)=>{
 res.set({'X-Robots-Tag':'noindex, nofollow, noarchive','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; connect-src 'self' "+clone+" wss://zjgstfgiirgjssnihaam.supabase.co; img-src 'self' data: blob: "+clone+"; style-src 'self' 'unsafe-inline'; font-src 'self' data:; frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'; script-src 'self'"});
 next();
});
app.get('/readyz',(_req,res)=>res.type('text/plain').send('qa-ready'));
app.use((req,res,next)=>{
 const h=req.get('authorization')||'';
 let ok=false;
 if(h.startsWith('Basic ')){
  const value=Buffer.from(h.slice(6),'base64').toString('utf8');
  const digest=createHash('sha256').update(value).digest();
  ok=timingSafeEqual(digest,Buffer.from(expected,'hex'));
 }
 if(!ok){res.set('WWW-Authenticate','Basic realm="INMOJCO QA privado", charset="UTF-8"');return res.status(401).type('text/plain').send('Acceso QA restringido');}
 next();
});
const root=resolve('dist');app.use(express.static(root,{index:false}));
app.get('*',(req,res)=>{if(req.path.startsWith('/assets/')||req.path.startsWith('/politicas/')||/\.[a-z0-9]+$/i.test(req.path))return res.sendStatus(404);res.sendFile(resolve(root,'index.html'));});
app.listen(Number(process.env.PORT||8080),'0.0.0.0');
