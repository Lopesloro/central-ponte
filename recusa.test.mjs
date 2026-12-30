import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import {generateKeyPairSync} from 'node:crypto'
import {spawn} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import fs from 'node:fs'
import os from 'node:os'
import {join} from 'node:path'
const MAC=process.env.PONTE_MAC||join(os.homedir(),'Documents/Cofre/_ai/projects/central-agencia/ponte.mjs')
const ouvir=s=>new Promise(ok=>s.listen(0,'127.0.0.1',()=>ok(s.address().port)))
const pausa=ms=>new Promise(r=>setTimeout(r,ms))
// Caso real de 30/12/2026: o ntfy não aceitava avisos do Render e o site ficava 55 s parado até dar 504.
test('com o aviso do Render recusado, o navegador acorda o Mac',async t=>{
 let assinantes=[],guardado='',conexoes=0,recusas=0
 const local=http.createServer((q,s)=>s.end('central'))
 const avisos=http.createServer((q,s)=>{
  if(q.method==='POST'){if(!q.headers['x-navegador']){recusas++;s.writeHead(429);return s.end()}guardado='{"event":"message"}\n';assinantes.forEach(a=>a.write(guardado));return s.end('{}')}
  conexoes++;s.writeHead(200);s.write('{"event":"open"}\n'+guardado);assinantes.push(s)
 })
 const pl=await ouvir(local),pa=await ouvir(avisos),porta=20000+Math.floor(Math.random()*20000),k=generateKeyPairSync('ed25519',{publicKeyEncoding:{type:'spki',format:'pem'},privateKeyEncoding:{type:'pkcs8',format:'pem'}})
 const p=spawn(process.execPath,[fileURLToPath(new URL('server.mjs',import.meta.url))],{stdio:'ignore',env:{PORT:porta,PUBLICA:k.publicKey,TOPICO:'t',AVISOS:'http://127.0.0.1:'+pa,ESPERA:'16000',REPETE:'500'}})
 t.after(()=>{p.kill();setTimeout(()=>process.exit(),50).unref()})
 const u='http://127.0.0.1:'+porta,arq=join(fs.mkdtempSync(join(os.tmpdir(),'p-')),'render.json')
 for(let i=0;i<50;i++){try{await fetch(u+'/_ponte/saude');break}catch{await pausa(50)}}
 fs.writeFileSync(arq,JSON.stringify({url:u,privada:k.privateKey,topico:'t',avisos:'http://127.0.0.1:'+pa}))
 const {iniciarPonte}=await import(MAC);iniciarPonte(arq,{porta:pl,silencio:1000})
 await pausa(300)
 const t0=Date.now(),r=await fetch(u+'/',{headers:{accept:'text/html'}}),h=await r.text()
 assert.equal(r.status,200);assert.ok(Date.now()-t0<1000);assert.match(h,/Ligando ao seu Mac/)
 assert.match(r.headers.get('content-security-policy'),/connect-src 'self' http:\/\/127/)
 assert.equal((await (await fetch(u+'/_ponte/pronto')).json()).pronto,false)
 await pausa(200);assert.equal((await (await fetch(u+'/_ponte/saude')).json()).aviso,'429')
 // Painel já aberto: o pedido fica na fila, o Render insiste e o aviso do navegador destrava sem reenviar.
 const preso=fetch(u+'/data',{method:'POST',body:'a=1'}).then(async x=>[x.status,await x.text()])
 await pausa(2300);assert.ok(recusas>=3,'insiste: '+recusas)
 // Silêncio do canal: o Mac tem de reabrir a escuta sozinho (pausa de 5 s entre tentativas).
 await pausa(4500);assert.ok(conexoes>=2,'reconectou: '+conexoes)
 await fetch('http://127.0.0.1:'+pa+'/t',{method:'POST',headers:{'x-navegador':'1'},body:'acorde'})
 assert.deepEqual(await preso,[200,'central'])
 assert.equal((await (await fetch(u+'/_ponte/pronto')).json()).pronto,true)
 assert.equal(await (await fetch(u+'/',{headers:{accept:'text/html'}})).text(),'central')
})
