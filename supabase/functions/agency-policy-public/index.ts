import {createClient} from 'npm:@supabase/supabase-js@2.117.3';
const client=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_ANON_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
const route=/^\/(?:functions\/v1\/)?agency-policy-public\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;
const headers={'Content-Type':'text/plain; charset=utf-8','X-Content-Type-Options':'nosniff','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'",'Referrer-Policy':'no-referrer'};
Deno.serve(async(req:Request)=>{
 const fail=(status:number,message:string)=>new Response(message,{status,headers});
 if(req.method!=='GET'&&req.method!=='HEAD')return fail(405,'Método no permitido');
 const url=new URL(req.url),match=route.exec(url.pathname);
 if(!match||url.search)return fail(404,'Documento no disponible');
 const {data,error}=await client.rpc('read_published_agency_policy',{target_document:match[1]});
 if(error)return fail(503,'Documento temporalmente no disponible');
 if(!Array.isArray(data)||data.length!==1)return fail(404,'Documento no disponible');
 const row=data[0];
 if(typeof row.document_text!=='string'||typeof row.document_sha256!=='string')return fail(503,'Documento no disponible');
 const bytes=new TextEncoder().encode(row.document_text);
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(b=>b.toString(16).padStart(2,'0')).join('');
 if(digest!==row.document_sha256)return fail(503,'Documento no disponible');
 return new Response(req.method==='HEAD'?null:bytes,{headers:{...headers,'ETag':'"'+digest+'"'}});
});
