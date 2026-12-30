import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import {generateKeyPairSync,sign} from 'node:crypto'
import {spawn} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import fs from 'node:fs'
import os from 'node:os'
import {join} from 'node:path'
const MAC=process.env.PONTE_MAC||join(os.homedir(),'Documents/Cofre/_ai/projects/central-agencia/ponte.mjs')
const ouvir=s=>new Promise(ok=>s.listen(0,'127.0.0.1',()=>ok(s.address().port)))
test('pedido atravessa Render → Mac e volta, com aviso para acordar',async t=>{
 const recebidos=[];let assinantes=[]
 const local=http.createServer((q,s)=>{let b='';q.on('data',d=>b+=d).on('end',()=>{recebidos.push({host:q.headers.host,url:q.url,b,cookie:q.headers.cookie});s.setHeader('set-cookie','central=abc; Secure');s.setHeader('x-interno','não');s.end('olá '+b)})})
 const avisos=http.createServer((q,s)=>{if(q.method==='POST'){assinantes.forEach(a=>a.write('{"event":"message"}\n'));s.end('{}')}else{s.writeHead(200);s.write('{"event":"open"}\n');assinantes.push(s)}})
 const pl=await ouvir(local),pa=await ouvir(avisos),porta=20000+Math.floor(Math.random()*20000),k=generateKeyPairSync('ed25519',{publicKeyEncoding:{type:'spki',format:'pem'},privateKeyEncoding:{type:'pkcs8',format:'pem'}})
 const p=spawn(process.execPath,[fileURLToPath(new URL('server.mjs',import.meta.url))],{env:{PORT:porta,PUBLICA:k.publicKey,TOPICO:'t',AVISOS:'http://127.0.0.1:'+pa,ESPERA:'2500'}})
 t.after(()=>{p.kill();setTimeout(()=>process.exit(),50).unref()})
 const u='http://127.0.0.1:'+porta
 for(let i=0;i<50;i++){try{await fetch(u+'/_ponte/saude');break}catch{await new Promise(r=>setTimeout(r,50))}}
 assert.equal((await fetch(u+'/_ponte/pegar')).status,401)
 assert.equal((await fetch(u+'/_ponte/responder',{method:'POST',body:'{}'})).status,401)
 const velha=String(Date.now()-120000)
 assert.equal((await fetch(u+'/_ponte/pegar',{headers:{'x-hora':velha,'x-assinatura':sign(null,Buffer.from('/_ponte/pegar '+velha),k.privateKey).toString('base64')}})).status,401)
 const fora=await fetch(u+'/');assert.equal(fora.status,504);assert.match(await fora.text(),/Mac não respondeu/)
 const arq=join(fs.mkdtempSync(join(os.tmpdir(),'p-')),'render.json')
 fs.writeFileSync(arq,JSON.stringify({url:u,privada:k.privateKey,topico:'t',avisos:'http://127.0.0.1:'+pa}))
 const {iniciarPonte}=await import(MAC)
 iniciarPonte(arq,{porta:pl})
 await new Promise(r=>setTimeout(r,6000)) // passa a janela que evita aviso repetido
 await new Promise(r=>setTimeout(r,2500))
 const r=await fetch(u+'/login',{method:'POST',headers:{cookie:'central=x'},body:new URLSearchParams({pass:'çã'})})
 assert.equal(r.status,200);assert.match(await r.text(),/^olá pass=/)
 assert.match(r.headers.get('set-cookie'),/central=abc/);assert.equal(r.headers.get('x-interno'),null)
 assert.equal(recebidos.at(-1).host,'127.0.0.1:'+porta);assert.equal(recebidos.at(-1).cookie,'central=x')
 const v=await Promise.all([1,2,3,4,5].map(n=>fetch(u+'/n'+n).then(x=>x.status)));assert.deepEqual(v,[200,200,200,200,200])
 assert.equal((await fetch(u+'/',{method:'POST',body:'x'.repeat(30000)})).status,413)
})
