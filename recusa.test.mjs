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
// Caso real de 30/12/2026: o ntfy recusava os avisos do Render (429) e o site ficava 55 s parado até dar 504.
test('com os avisos recusados, o Mac mantém a ligação sozinho e um pedido lento não trava os outros',async t=>{
 let conexoes=0,recusas=0,ligar=false
 const local=http.createServer((q,s)=>q.url==='/lento'?setTimeout(()=>s.end('lento'),3000):s.end('central'))
 const avisos=http.createServer((q,s)=>{if(q.method==='POST'){recusas++;s.writeHead(429);return s.end()}conexoes++;s.writeHead(200);s.write('{"event":"open"}\n')})
 const pl=await ouvir(local),pa=await ouvir(avisos),porta=20000+Math.floor(Math.random()*20000),k=generateKeyPairSync('ed25519',{publicKeyEncoding:{type:'spki',format:'pem'},privateKeyEncoding:{type:'pkcs8',format:'pem'}})
 const p=spawn(process.execPath,[fileURLToPath(new URL('server.mjs',import.meta.url))],{stdio:'ignore',env:{PORT:porta,PUBLICA:k.publicKey,TOPICO:'canal-secreto',AVISOS:'http://127.0.0.1:'+pa,ESPERA:'9000',REPETE:'300',RECUSADO:'1500'}})
 t.after(()=>{p.kill();setTimeout(()=>process.exit(),50).unref()})
 const u='http://127.0.0.1:'+porta,arq=join(fs.mkdtempSync(join(os.tmpdir(),'p-')),'render.json'),html={headers:{accept:'text/html'}}
 for(let i=0;i<50;i++){try{await fetch(u+'/_ponte/saude');break}catch{await pausa(50)}}
 fs.writeFileSync(arq,JSON.stringify({url:u,privada:k.privateKey,topico:'t',avisos:'http://127.0.0.1:'+pa}))
 const {iniciarPonte}=await import(MAC);iniciarPonte(arq,{porta:pl,silencio:800,ritmo:200,manter:()=>ligar})
 const t0=Date.now(),r=await fetch(u+'/',html),h=await r.text()
 assert.ok(Date.now()-t0<1000);assert.match(h,/Ligando ao seu Mac/);assert.ok(!h.includes('canal-secreto'))
 const pronto=async()=>(await (await fetch(u+'/_ponte/pronto')).json()).pronto
 assert.equal(await pronto(),false)
 const preso=fetch(u+'/data',{method:'POST',body:'a=1'}).then(x=>x.text())
 await pausa(1200);assert.equal((await (await fetch(u+'/_ponte/saude')).json()).aviso,'429')
 assert.ok(recusas<=2,'não insiste em quem recusou: '+recusas)
 ligar=true;assert.equal(await preso,'central');assert.equal(await pronto(),true)
 const lento=fetch(u+'/lento').then(x=>x.text());await pausa(200)
 const t1=Date.now();assert.equal(await (await fetch(u+'/',html)).text(),'central');assert.ok(Date.now()-t1<1000,'travou '+(Date.now()-t1))
 assert.equal(await lento,'lento')
 await pausa(3500);assert.ok(conexoes>=2,'canal mudo é refeito: '+conexoes)
})
