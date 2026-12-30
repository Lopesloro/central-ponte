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
const fila=[],abertos=new Map();let ouvinte=null,vistoEm=0,avisadoEm=0
const seguro={'cache-control':'no-store','x-robots-tag':'noindex, nofollow','x-content-type-options':'nosniff'}
const pagina=t=>'<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Central da Agência</title><body style="font:16px/1.6 system-ui;max-width:34rem;margin:15vh auto;padding:0 20px"><h1 style="font-size:22px">'+t+'</h1><p>Confira se o Mac está ligado e com internet. Depois, atualize a página.</p></body></html>'
async function corpo(req,max){let n=0;const p=[];for await(const c of req){n+=c.length;if(n>max)throw Error('grande');p.push(c)}return Buffer.concat(p)}
function entregar(){
 if(!ouvinte||!fila.length)return
 const o=ouvinte;ouvinte=null;clearTimeout(o.t)
 o.res.end(JSON.stringify(fila.splice(0)))
}
function acordar(){
 if(ouvinte||Date.now()-vistoEm<8000||Date.now()-avisadoEm<8000)return
 avisadoEm=Date.now()
 fetch(AVISOS+'/'+topico,{method:'POST',body:'acorde',signal:AbortSignal.timeout(10000)}).catch(()=>{avisadoEm=0})
}
http.createServer(async(req,res)=>{
 const fim=(s,t,tipo='text/html; charset=utf-8')=>{if(!res.headersSent){res.writeHead(s,{...seguro,'content-type':tipo});res.end(t)}}
 try{
  if(req.url==='/_ponte/saude')return fim(200,'ok','text/plain')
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
  const dados=await corpo(req,20000),id=randomUUID()
  const t=setTimeout(()=>{abertos.delete(id);const i=fila.findIndex(x=>x.id===id);if(i>=0)fila.splice(i,1);fim(504,pagina('O Mac não respondeu'))},Number(ESPERA))
  abertos.set(id,{res,t})
  const {cookie,origin,accept}=req.headers
  fila.push({id,url:req.url,metodo:req.method,headers:{cookie,origin,accept,'content-type':req.headers['content-type']},corpo:dados.toString('base64'),uso:/(?:^|; )central=/.test(cookie||'')})
  acordar();entregar()
 }catch(e){fim(e.message==='grande'?413:500,pagina('Falha ao passar o pedido'))}
}).listen(Number(PORT))
