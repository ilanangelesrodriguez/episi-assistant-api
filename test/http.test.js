import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../src/app.js';
import { readConfig } from '../src/config/env.js';
const config=readConfig({DIFY_API_KEY:'mock',API_ACCESS_KEY:'a'.repeat(40),SESSION_SECRET:'s'.repeat(40),CORS_ORIGINS:'https://frontend.example'});
const conversationId='123e4567-e89b-12d3-a456-426614174000';
test('rutas HTTP, Swagger, autenticación, CORS y sesión',async t=>{
 const calls=[];const app=createApp({config,dify:{async send(x){calls.push(x);return {messageId:'m1',conversationId,answer:'Respuesta de prueba',sources:[],createdAt:null};}}});
 const server=app.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise(resolve=>server.close(resolve)));const base=`http://127.0.0.1:${server.address().port}`;
 const post=(body,auth=config.accessKey)=>fetch(base+'/api/v1/chat/messages',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${auth}`},body:JSON.stringify(body)});
 assert.equal((await fetch(base+'/api/v1/health')).status,200);assert.match(await (await fetch(base+'/docs')).text(),/swagger-ui/);assert.equal((await fetch(base+'/openapi.json')).status,200);assert.equal((await post({query:'hola'},'wrong')).status,401);assert.equal((await post({query:' '})).status,400);const first=await post({query:'hola'});assert.equal(first.status,200);const {data}=await first.json();assert.equal((await post({query:'seguimiento',conversationId:data.conversationId,sessionToken:data.sessionToken})).status,200);assert.equal(calls[0].user,calls[1].user);assert.equal((await post({query:'hola',conversationId})).status,400);assert.equal((await fetch(base+'/missing')).status,404);
 const cors=await fetch(base+'/api/v1/health',{headers:{Origin:'https://frontend.example'}});assert.equal(cors.headers.get('access-control-allow-origin'),'https://frontend.example');const denied=await fetch(base+'/api/v1/health',{headers:{Origin:'https://evil.example'}});assert.equal(denied.headers.get('access-control-allow-origin'),null);
});
