import express from 'express';
import { readConfig, isReady } from './config/env.js';
import { ApiError } from './errors.js';
import { createDifyClient } from './services/dify.js';
import { sendChat } from './services/chat.js';
import { requestSecurity, requireAccess, errorHandler } from './middleware/security.js';
import { openapi } from './docs/openapi.js';
import { docsHtml, docsJs, docsCss, docsCsp } from './docs/ui.js';
export function createApp({ config = readConfig(), dify = createDifyClient(config) } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(requestSecurity(config));
  app.get('/', (req,res) => res.json({name:'EPISI Assistant API',version:'1.0.0',docs:'/docs',openapi:'/openapi.json',health:'/api/v1/health'}));
  app.get('/docs', (req,res) => res.set('Content-Security-Policy',docsCsp).type('html').send(docsHtml));
  app.get('/docs/init.js',(req,res)=>res.type('application/javascript').send(docsJs));
  app.get('/docs/theme.css',(req,res)=>res.type('text/css').send(docsCss));
  app.get('/openapi.json',(req,res)=>res.json(openapi));
  app.get('/api/v1/health',(req,res)=>{ const ready = isReady(config); res.status(ready?200:503).json({success:ready,status:ready?'ok':'not_configured',configured:ready,requestId:req.requestId}); });
  app.post('/api/v1/chat/messages',requireAccess(config),(req,res,next)=>{ if (!req.is('application/json')) return next(new ApiError(415,'UNSUPPORTED_MEDIA_TYPE','Usa Content-Type: application/json.')); next(); },express.json({limit:'12kb'}),async(req,res)=>{ const data = await sendChat(req.body,config,dify); res.json({success:true,data,requestId:req.requestId}); });
  app.use((req,res,next)=>next(new ApiError(404,'NOT_FOUND','Ruta no encontrada. Consulta /docs.')));
  app.use(errorHandler);
  return app;
}
export default createApp();
