// Porta de entrada da Central. Não guarda nada: passa cada pedido ao Mac e devolve a resposta.
import http from 'node:http'
import {randomUUID,verify} from 'node:crypto'
import config from './config.json' with {type:'json'}
const {PUBLICA:publica=config.publica,TOPICO:topico,AVISOS='https://ntfy.sh',PORT=10000,ESPERA='55000'}=process.env
// Só o Mac tem a chave privada. A assinatura vale um minuto e só para a rota assinada.
const doMac=req=>{
 const t=req.headers['x-hora']||'',a=req.headers['x-assinatura']||''
 if(!(Math.abs(Date.now()-Number(t))<60000))return false
 try{return verify(null,Buffer.from(req.url+' '+t),publica,Buffer.from(a,'base64'))}catch{return false}
}
if(!topico)throw Error('Defina TOPICO')
const fila=[],abertos=new Map();let ouvinte=null,vistoEm=0,avisadoEm=0,aviso='nenhum'
const VERSAO=3,REPETE=Number(process.env.REPETE||8000),RECUSADO=Number(process.env.RECUSADO||60000)
const acordado=()=>!!ouvinte||Date.now()-vistoEm<8000
const seguro={'cache-control':'no-store','x-robots-tag':'noindex, nofollow','x-content-type-options':'nosniff'}
const pagina=t=>'<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Central da Agência</title><body style="font:16px/1.6 system-ui;max-width:34rem;margin:15vh auto;padding:0 20px"><h1 style="font-size:22px">'+t+'</h1><p>Confira se o Mac está ligado e com internet. Depois, atualize a página.</p></body></html>'
async function corpo(req,max){let n=0;const p=[];for await(const c of req){n+=c.length;if(n>max)throw Error('grande');p.push(c)}return Buffer.concat(p)}
function entregar(){
 if(!ouvinte||!fila.length)return
 const o=ouvinte;ouvinte=null;clearTimeout(o.t)
 o.res.end(JSON.stringify(fila.splice(0)))
}
// O Mac fica conectado por conta própria. O ntfy é só reserva para quando ele não está: costuma recusar
// o Render (429, limite por endereço), então após uma recusa espera um minuto.
function acordar(){
 if(ouvinte||Date.now()-avisadoEm<(/^2|nenhum/.test(aviso)?REPETE:Math.max(REPETE,RECUSADO)))return
 avisadoEm=Date.now()
 fetch(AVISOS+'/'+topico,{method:'POST',body:'acorde',signal:AbortSignal.timeout(10000)}).then(r=>{aviso=String(r.status);if(!r.ok)console.error('aviso recusado',r.status)},e=>{aviso=e.name;console.error('aviso falhou',e.name)})
}
// Enquanto houver pedido parado, avisa de novo.
setInterval(()=>{if(fila.length)acordar()},Math.min(REPETE,2000)).unref()
function espera(){
 const n=randomUUID()
 const h='<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Central da Agência</title><body style="font:16px/1.6 system-ui;max-width:34rem;margin:15vh auto;padding:0 20px"><h1 id="t" style="font-size:22px">Ligando ao seu Mac…</h1><p id="p">Abre sozinho em alguns segundos.</p><button id="b" hidden style="font:inherit;padding:10px 18px">Tentar de novo</button><noscript>Atualize a página em alguns segundos.</noscript><script nonce="'+n+'">'+
 'const pausa=ms=>new Promise(r=>setTimeout(r,ms));b.onclick=()=>location.reload();'+
 '(async()=>{for(let i=0;i<30;i++){await pausa(i<8?700:2000);try{const r=await fetch("/_ponte/pronto",{cache:"no-store"});if((await r.json()).pronto)return location.reload()}catch{}}t.textContent="O Mac não respondeu";p.textContent="Confira se o Mac está ligado e com internet.";b.hidden=false})()</script></body></html>'
 return [h,"default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-"+n+"'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'"]
}
http.createServer(async(req,res)=>{
 const fim=(s,t,tipo='text/html; charset=utf-8')=>{if(!res.headersSent){res.writeHead(s,{...seguro,'content-type':tipo});res.end(t)}}
 try{
  if(req.url==='/_ponte/saude')return fim(200,JSON.stringify({ok:true,versao:VERSAO,aviso}),'application/json')
  if(req.url==='/_ponte/pronto')return fim(200,JSON.stringify({pronto:acordado()}),'application/json')
  if(req.url.startsWith('/_ponte/')){
   if(!doMac(req))return fim(401,'','text/plain')
   vistoEm=Date.now()
   if(req.url==='/_ponte/pegar'){
    if(ouvinte){clearTimeout(ouvinte.t);ouvinte.res.end('[]')}
    res.writeHead(200,{'content-type':'application/json'})
    const o={res,t:setTimeout(()=>{if(ouvinte===o)ouvinte=null;vistoEm=Date.now();res.end('[]')},25000)}
    ouvinte=o;res.on('close',()=>{clearTimeout(o.t);if(ouvinte===o)ouvinte=null})
    return entregar()
   }
   if(req.url==='/_ponte/responder'&&req.method==='POST'){
    const r=JSON.parse(await corpo(req,20e6)),p=abertos.get(r.id)
    if(p){abertos.delete(r.id);clearTimeout(p.t);if(!p.res.headersSent){p.res.writeHead(r.status,{...seguro,...r.headers});p.res.end(Buffer.from(r.corpo,'base64'))}}
    return fim(200,'ok','text/plain')
   }
   return fim(404,'','text/plain')
  }
  if(!['GET','POST'].includes(req.method))return fim(405,'')
  if(req.url==='/favicon.ico')return fim(204,'')
  if(abertos.size>=40)return fim(503,pagina('Muitos acessos ao mesmo tempo'))
  if(req.method==='GET'&&!acordado()&&/text\/html/.test(req.headers.accept||'')&&!['iframe','video','image'].includes(req.headers['sec-fetch-dest'])){
   acordar();const [h,csp]=espera();res.setHeader('content-security-policy',csp);return fim(200,h)
  }
  const dados=await corpo(req,20000),id=randomUUID()
  const t=setTimeout(()=>{abertos.delete(id);const i=fila.findIndex(x=>x.id===id);if(i>=0)fila.splice(i,1);fim(504,pagina('O Mac não respondeu'))},Number(ESPERA))
  abertos.set(id,{res,t})
  const {cookie,origin,accept}=req.headers
  fila.push({id,url:req.url,metodo:req.method,headers:{cookie,origin,accept,'content-type':req.headers['content-type']},corpo:dados.toString('base64'),uso:/(?:^|; )central=/.test(cookie||'')})
  acordar();entregar()
 }catch(e){fim(e.message==='grande'?413:500,pagina('Falha ao passar o pedido'))}
}).listen(Number(PORT))
