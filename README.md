# EPISI Assistant API

Backend REST para el asistente de orientación administrativa y académica de la Escuela Profesional de Ingeniería de Sistemas e Informática (EPISI), Universidad Nacional del Santa. Node.js 22, Express 5, Dify Cloud (Chatflow RAG) y Gemini. Documentación interactiva Swagger UI / OpenAPI 3.0.3.

## Arquitectura

Cliente autorizado → Express (Vercel) → Dify `/v1/chat-messages` → Chatflow → Gemini + documentos EPISI.

Dify conserva la conversación y genera la respuesta. Express protege la clave de Dify, valida la entrada y normaliza respuestas, errores y fuentes. No se requiere MySQL, otra base vectorial ni una clave de Gemini en Express. Los documentos ya están indexados en Dify y no deben subir al repositorio.

## 1. Preparar Dify

1. En EPISI Assistant, publica el Chatflow y verifica que responde en la vista previa.
2. En Punto de acceso > API de servicio backend, deja la API activa.
3. Pulsa Clave de API > Crear nueva clave y copia la clave de aplicación (normalmente `app-...`). No uses la clave de la base de conocimiento ni la clave Gemini.
4. Mantén habilitadas las citas en el Chatflow si deseas recibir fuentes.

## 2. Ejecutar localmente

Requisitos: Node.js 22 LTS y npm. Abre una terminal dentro de la carpeta que contiene package.json.

```bash
npm install
```

En PowerShell:

```powershell
Copy-Item .env.example .env
```

En Linux/macOS o Git Bash:

```bash
cp .env.example .env
```

Genera dos secretos independientes ejecutando este comando dos veces:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Edita `.env` con valores reales (no uses los ejemplos literales):

| Variable | Valor |
|---|---|
| `DIFY_BASE_URL` | `https://api.dify.ai/v1` (sin `/chat-messages`) |
| `DIFY_API_KEY` | Clave de aplicación de Dify |
| `API_ACCESS_KEY` | Primer secreto aleatorio. Autoriza el consumo de Express |
| `SESSION_SECRET` | Segundo secreto aleatorio. Firma los tokens de sesión |
| `DIFY_TIMEOUT_MS` | `50000` (máximo configurable 55000) |
| `CORS_ORIGINS` | Opcional, orígenes exactos separados por comas; vacío por defecto |
| `PORT` | `3000` (solo local) |

```bash
npm run check
npm test
npm run dev
```

- Swagger: http://localhost:3000/docs
- Estado: http://localhost:3000/api/v1/health
- OpenAPI: http://localhost:3000/openapi.json

En Swagger pulsa **Authorize**, pega únicamente `API_ACCESS_KEY` (sin `Bearer `), autoriza y cierra el diálogo. Abre POST /api/v1/chat/messages > Try it out > Execute. El primer ejemplo contiene solo query. Copia los campos `conversationId` y `sessionToken` reales para el segundo ejemplo. Swagger UI obtiene sus archivos JS y CSS de jsDelivr con versión fija; si la red bloquea ese CDN, usa Postman o el contrato `/openapi.json` directamente. La clave de autorización no se persiste por defecto.

## 3. Endpoints

| Método | Ruta | Autorización |
|---|---|---|
| GET | `/` | No |
| GET | `/docs` | No |
| GET | `/openapi.json` | No |
| GET | `/api/v1/health` | No |
| POST | `/api/v1/chat/messages` | Bearer API_ACCESS_KEY |

Health comprueba que existan variables y que sean distintas, no verifica que Dify o Gemini funcionen en vivo. El endpoint de chat usa `blocking`, no SSE. No reintenta automáticamente una generación fallida para evitar mensajes duplicados y consumo adicional.

Primera pregunta:

```json
{"query":"¿Cómo justifico una inasistencia por salud?"}
```

Respuesta de ejemplo (no es una ejecución real):

```json
{
  "success": true,
  "data": {
    "messageId": "uuid-del-mensaje",
    "conversationId": "123e4567-e89b-12d3-a456-426614174000",
    "answer": "Respuesta del asistente en Markdown.",
    "sources": [{"document":"justificacion_inasistencias.md","score":0.89}],
    "createdAt":"2026-11-25T23:00:00.000Z",
    "sessionToken":"TOKEN_FIRMADO_DEVUELTO"
  },
  "requestId":"uuid-de-solicitud"
}
```

Siguiente pregunta (sustituye ambos valores por los reales):

```json
{"query":"¿Y cuál es el plazo?","conversationId":"123e4567-e89b-12d3-a456-426614174000","sessionToken":"TOKEN_FIRMADO_DEVUELTO"}
```

El backend genera un identificador anónimo de usuario y lo incluye en un token firmado que vence tras siete días. Dify recibe el mismo `user` al continuar. No se expone un campo `user` manipulable por el cliente. El token de sesión es una credencial de posesión, no autenticación institucional. No lo compartas; Dify valida la pertenencia de la conversación al usuario. Si vence o rotas SESSION_SECRET, inicia otra conversación. Las conversaciones del WebApp de Dify y de la API son independientes.

`sources` contiene nombres y metadatos disponibles de fragmentos recuperados, no citas verificadas por el backend. Puede ser vacío. Los artículos/páginas exactos dependen de los documentos y del prompt. No devuelve el contenido completo de los fragmentos.

## 4. Crear el repositorio en GitHub

Nombre: `episi-assistant-api`

Descripción: `API REST para EPISI Assistant, chatbot de orientación administrativa y académica de la UNS, desarrollado con Express.js, Dify, Gemini y Swagger.`

Crea un repositorio vacío (privado recomendado al inicio), sin README ni .gitignore automáticos. Tras ejecutar npm install, conserva y sube el package-lock.json que se genera. El ZIP no contiene lockfile porque no fue posible acceder al registro npm durante su preparación.

```bash
git init
git add .
git commit -m "feat: implement EPISI Assistant REST API"
git branch -M main
git remote add origin https://github.com/TU_USUARIO/episi-assistant-api.git
git push -u origin main
```

Verifica antes de subir que `.env` y `node_modules` no aparezcan en `git status`. `.env.example` sí debe subirse.

## 5. Desplegar en Vercel

1. Ingresa a https://vercel.com/new y conecta tu GitHub.
2. Importa `episi-assistant-api`.
3. Root Directory: carpeta donde está `package.json` (normalmente `./`). Framework: Express si aparece. Deja el build y output directory automáticos, no selecciones Vite ni Next.js.
4. Node.js: 22.x. Install Command automático (`npm install` o `npm ci` si existe lockfile).
5. Agrega en Environment Variables `DIFY_BASE_URL`, `DIFY_API_KEY`, `API_ACCESS_KEY`, `SESSION_SECRET` y `DIFY_TIMEOUT_MS` en Production (y Preview si deseas probarlo ahí). No agregues PORT para el despliegue. CORS_ORIGINS es opcional.
6. Deploy. Vercel detecta `src/app.js` con exportación por defecto de Express. No se necesita `vercel.json` para este patrón. Si ajustas la duración de funciones en el panel, debe superar el timeout de Dify (50 s por defecto); comprueba que Fluid Compute esté activo.
7. Abre `https://TU-DOMINIO.vercel.app/docs` y prueba el endpoint con Swagger. Comprueba health y los logs si hay errores.
8. Después de cambiar variables en Vercel, vuelve a desplegar para aplicarlas.

## 6. Errores y seguridad

- 400: JSON, consulta o sesión inválida.
- 401: clave de Express ausente o incorrecta.
- 404: ruta o conversación no encontrada.
- 413: cuerpo demasiado grande (límite 12 KB).
- 415: formato no admitido.
- 429: cuota de Dify/Gemini; respeta Retry-After.
- 502: fallo de conexión o respuesta de Dify inválida.
- 503: falta configurar el backend o Dify no acepta credenciales.
- 504: tiempo de espera excedido.

Los errores de proveedor se normalizan; no se exponen mensajes crudos ni claves. Los logs de error solo contienen identificador de solicitud, código y estado. La API no persiste preguntas por su cuenta; Dify/Google pueden conservar datos según su configuración y condiciones. No envíes DNI, documentos privados, credenciales ni notas personales. Si vas a mostrar Markdown en un frontend, sanitiza el HTML y no uses `v-html` directamente con contenido generado.

**Esta versión protege el chat con una clave compartida para pruebas controladas o integración servidor a servidor. No incrustes API_ACCESS_KEY, SESSION_SECRET ni DIFY_API_KEY en Vue ni en una app móvil.** Para un chatbot abierto al público, implementa autenticación/limitación de consumo distribuida (por ejemplo, Vercel Firewall o un almacén Redis con reglas por usuario/IP), control de abuso y una política de privacidad. CORS no sustituye autenticación. No se incluye rate limiting distribuido, autenticación universitaria, historial propio ni streaming en esta versión. Si la WebApp de Dify sigue pública, se puede consumir su cuota por esa vía independientemente de este backend; limita su acceso si corresponde.

## 7. Pruebas

`npm run test:unit` ejecuta pruebas de configuración, validación, sesión firmada, petición a Dify simulada, citas, continuidad y errores. `npm test` añade una prueba HTTP real contra Express con Dify simulado. Las pruebas unitarias (8) y la comprobación de sintaxis se ejecutaron correctamente en Node.js 22 durante la preparación. No se pudo instalar Express en ese entorno por bloqueo DNS de npm, ni ejecutar la prueba HTTP o comprobar el despliegue real. Ejecuta npm install y npm test en tu equipo antes de publicar. La integración real requiere tu clave privada y un Chatflow publicado.

Referencias:
- https://vercel.com/docs/frameworks/backend/express
- https://vercel.com/docs/environment-variables
- https://docs.dify.ai/en/api-reference/guides/chatflow
