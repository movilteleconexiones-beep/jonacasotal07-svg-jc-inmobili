/**
 * Small dependency-free PDF exporter for the Colombian privacy-policy draft.
 * All PDF syntax is ASCII; text is hex-encoded WinAnsi (Spanish/Latin text).
 * Unsupported characters fail explicitly rather than silently corrupt legal text.
 * This is a draft rendering, not a signed document or the canonical signed bytes.
 */
const WIDTH=595, HEIGHT=842, MARGIN=48, COLUMNS=75, LINES=46;
const special: Record<string,number>={
 '€':128,'‚':130,'ƒ':131,'„':132,'…':133,'†':134,'‡':135,'ˆ':136,'‰':137,'Š':138,'‹':139,'Œ':140,'Ž':142,
 '‘':145,'’':146,'“':147,'”':148,'•':149,'–':150,'—':151,'˜':152,'™':153,'š':154,'›':155,'œ':156,'ž':158,'Ÿ':159,
};
function hex(value:string):string {
 return Array.from(value).map(char=>{
  const code=char.codePointAt(0)!;
  const byte=code>=32&&code<=126||code>=160&&code<=255?code:special[char];
  if(byte===undefined)throw new Error('El documento contiene caracteres no compatibles con esta exportación PDF. Revisa los datos o conserva el borrador de texto.');
  return byte.toString(16).padStart(2,'0');
 }).join('');
}
function wrap(value:string):string[]{
 const lines:string[]=[];
 for(const paragraph of value.split(/\r?\n/)){
  let line=paragraph;
  while(line.length>COLUMNS){
   let end=line.lastIndexOf(' ',COLUMNS);
   if(end<=0)end=COLUMNS;
   lines.push(line.slice(0,end));
   line=line.slice(end).replace(/^ /,'');
  }
  lines.push(line);
 }
 return lines;
}
function text(font:string,size:number,x:number,y:number,value:string){
 return 'BT /'+font+' '+size+' Tf 1 0 0 1 '+x+' '+y+' Tm <'+hex(value)+'> Tj ET\n';
}
export function privacyDraftPdf(draft:string):string{
 if(!draft.startsWith('BORRADOR PARA REVISIÓN — NO APROBADO, NO FIRMADO, NO PUBLICAR')||draft.length>100000)
  throw new Error('Se requiere un borrador de política válido.');
 return renderPolicyPdf(draft,'BORRADOR · NO FIRMADO · NO PUBLICAR','Documento de revisión');
}
/** Unsigned final text for external signing. Does not assert an existing signature. */
export function privacyExternalSignaturePdf(finalText:string):string{
 if(!finalText.startsWith('Política de tratamiento de datos personales — ')||finalText.length>100000||/BORRADOR|NO PUBLICAR|Plantilla candidata/i.test(finalText))throw new Error('Se requiere el texto final de la política.');
 return renderPolicyPdf(finalText+'\n\nFirma del representante autorizado: __________________________\nFecha de firma: __________________________','TEXTO FINAL PARA FIRMA EXTERNA','Política · Firma a cargo del titular');
}
function renderPolicyPdf(content:string,header:string,footer:string):string{
 const lines=wrap(content),count=Math.ceil(lines.length/LINES);
 const objects:string[]=[
  '<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Kids ['+Array.from({length:count},(_,i)=>(5+i*2)+' 0 R').join(' ')+'] /Count '+count+' >>',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
 ];
 for(let page=0;page<count;page++){
  const contentId=6+page*2;
  let stream='0.06 0.16 0.30 rg\n'+text('F2',16,MARGIN,HEIGHT-50,'POLÍTICA DE TRATAMIENTO DE DATOS')+
   '0.55 0.18 0.10 rg\n'+text('F2',10,MARGIN,HEIGHT-72,header)+
   '0.06 0.16 0.30 RG 0.7 w 48 752 m 547 752 l S\n0.10 0.14 0.20 rg\n';
  for(const [i,line] of lines.slice(page*LINES,(page+1)*LINES).entries()){
   if(line)stream+=text('F1',10.5,MARGIN,730-i*14.5,line);
  }
  stream+='0.06 0.16 0.30 RG 0.7 w 48 58 m 547 58 l S\n'+text('F2',9,MARGIN,40,footer+' · Página '+(page+1)+' de '+count);
  objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+WIDTH+' '+HEIGHT+'] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents '+contentId+' 0 R >>');
  objects.push('<< /Length '+stream.length+' >>\nstream\n'+stream+'endstream');
 }
 let pdf='%PDF-1.4\n';const offsets=[0];
 objects.forEach((object,i)=>{offsets.push(pdf.length);pdf+=(i+1)+' 0 obj\n'+object+'\nendobj\n';});
 const xref=pdf.length;
 pdf+='xref\n0 '+offsets.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+
  'trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';
 return pdf;
}
