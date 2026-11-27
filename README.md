<div align="center">

# ✦ EPISI Assistant API

**Conversaciones con contexto. Cuentas administradas. Historial persistente.**

API REST que conecta tu aplicación con Dify y PostgreSQL.

![Versión 2.0.0](https://img.shields.io/badge/versi%C3%B3n-2.0.0-2563eb?style=flat-square)
![Node.js 22](https://img.shields.io/badge/Node.js-22-43853d?style=flat-square&logo=nodedotjs&logoColor=white)
![Express 5](https://img.shields.io/badge/Express-5-111827?style=flat-square&logo=express&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169e1?style=flat-square&logo=postgresql&logoColor=white)

[Inicio rápido](#-inicio-rápido) · [Configuración](#-configuración) · [API](#-rutas-principales) · [Mantenimiento](#-comandos-y-mantenimiento)

</div>

---

| 🔐 Acceso administrado | 💬 Conversaciones persistentes | ⚡ Integración con Dify |
| :--- | :--- | :--- |
| Usuarios, invitados y sesiones revocables | Historial por cuenta y continuidad entre dispositivos | Contexto conversacional y referencias documentales |

## 🚀 Inicio rápido

Necesitas Node.js 22, una base PostgreSQL y una aplicación Dify con clave de API.

### ① Instala y configura

Desde la raíz del proyecto, en PowerShell:

```powershell
npm install
Copy-Item .env.example .env
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Edita `.env` con tus credenciales. Usa la clave generada como `API_ACCESS_KEY` y una contraseña de entre 12 y 128 caracteres para `ADMIN_PASSWORD`.

### ② Prepara la base e inicia

```powershell
npm run db:migrate
npm run db:admin
npm run dev
```

La migración crea el esquema `episi`. El comando de administrador crea la cuenta del correo indicado; si ya existe, termina con error sin modificarla. Retira `ADMIN_PASSWORD` del entorno después del alta.

### ③ Verifica la conexión

```powershell
Invoke-RestMethod http://localhost:3000/api/v1/health
```

La respuesta esperada es `success: true` con `data.status: "ok"`. Esta ruta verifica la conexión con PostgreSQL.

---

## ⚙️ Configuración

Usa [`.env.example`](.env.example) como referencia.

| Variable | Uso | Valor predeterminado |
| --- | --- | --- |
| `DATABASE_URL` | Conexión PostgreSQL con TLS | Obligatoria |
| `API_ACCESS_KEY` | Clave de servicio de 32 caracteres o más, distinta de la de Dify | Obligatoria |
| `DIFY_API_KEY` | Clave de la aplicación Dify | Obligatoria |
| `DIFY_BASE_URL` | URL HTTPS de Dify | `https://api.dify.ai/v1` |
| `PORT` | Puerto HTTP | `3000` |
| `DIFY_TIMEOUT_MS` | Tiempo máximo de espera a Dify | `50000` |
| `GUEST_DAILY_LIMIT` | Consultas diarias por invitado | `10` |
| `USER_DAILY_LIMIT` | Consultas diarias por usuario | `100` |
| `GLOBAL_DAILY_LIMIT` | Cuota global diaria | `500` |
| `GUEST_HOURS` | Vigencia del acceso de invitado, en horas | `24` |
| `SESSION_DAYS` | Vigencia de sesiones de cuentas, en días | `7` |
| `ADMIN_EMAIL` | Correo del administrador inicial | Solo para `db:admin` |
| `ADMIN_NAME` | Nombre del administrador inicial | `Administrador EPISI` |
| `ADMIN_PASSWORD` | Contraseña del administrador inicial | Solo para `db:admin` |

> [!IMPORTANT]
> En Neon, usa una conexión directa con un host sin `-pooler`: la API utiliza bloqueos de sesión de PostgreSQL. Las cuotas diarias se calculan en UTC.

## 🔐 Integración y autenticación

El frontend debe consumir la API mediante un backend o proxy de confianza, como el servidor de Next.js.

| Cabecera | Cuándo enviarla |
| --- | --- |
| `Authorization: Bearer <API_ACCESS_KEY>` | En todas las rutas de `/api/v1`, excepto `/health` |
| `X-EPISI-Session: <token>` | En las rutas que requieren una sesión iniciada |
| `Content-Type: application/json` | Al enviar un cuerpo JSON |

El proxy debe guardar el token de sesión en una cookie HttpOnly y añadir las cabeceras al llamar a la API.

> [!WARNING]
> Mantén `API_ACCESS_KEY` en el entorno del servidor. No la publiques en variables `NEXT_PUBLIC_*` ni en código del navegador.

## 📡 Rutas principales

Todas las rutas usan el prefijo `/api/v1`. Los cuerpos se envían como JSON y `:id` representa un UUID.

| Método | Ruta | Cuerpo o función |
| --- | --- | --- |
| `GET` | `/health` | Disponibilidad y conexión a la base; sin autenticación |
| `POST` | `/auth/login` | `{email, password}` |
| `POST` | `/auth/guest` | `{}`; crear acceso de invitado |
| `GET` | `/auth/me` | Consultar la cuenta de la sesión |
| `POST` | `/auth/logout` | Revocar la sesión actual |
| `POST` | `/auth/password` | `{currentPassword, newPassword}` |
| `GET` | `/admin/users?page=1` | Listar usuarios |
| `POST` | `/admin/users` | `{name, email, password}` |
| `PATCH` | `/admin/users/:id` | `{active}` |
| `POST` | `/admin/users/:id/password` | `{password}` |
| `GET` | `/conversations?page=1` | Listar conversaciones propias |
| `POST` | `/conversations` | `{}`; crear conversación |
| `PATCH` | `/conversations/:id` | `{title}` |
| `DELETE` | `/conversations/:id` | Eliminar conversación |
| `GET` | `/conversations/:id/messages?page=1` | Consultar mensajes |
| `POST` | `/conversations/:id/messages` | `{query, requestId}` |

Las rutas `/admin/*` requieren una sesión de administrador. Las cuentas creadas deben cambiar su contraseña al ingresar. Suspender una cuenta o restablecer su contraseña revoca sus sesiones.

Para enviar mensajes, usa un `requestId` UUID único por turno. La API comprueba la titularidad de cada conversación y devuelve `404` si pertenece a otra cuenta.

## 💬 Sesiones y conversaciones

- **Usuarios:** historial persistente entre dispositivos al iniciar sesión con la misma cuenta.
- **Invitados:** acceso temporal; cerrar sesión revoca el token, sin recuperación ni asociación automática con una cuenta.
- **Continuidad:** Dify recibe el UUID del usuario y su identificador de conversación. La memoria depende de Dify; la API no reenvía todo el historial.
- **Envíos:** un bloqueo por conversación serializa las solicitudes. Repetir un turno exitoso con el mismo `requestId` devuelve el resultado anterior.
- **Resultados ambiguos:** la conversación queda bloqueada para nuevos envíos y conserva el historial para lectura. No se reenvía automáticamente.
- **Eliminación:** la API intenta borrar primero el contexto de la conversación en Dify.

---

## 🛠️ Comandos y mantenimiento

| Comando | Función |
| --- | --- |
| `npm run dev` | Iniciar con recarga automática |
| `npm start` | Iniciar sin recarga automática |
| `npm run db:migrate` | Crear el esquema y las tablas |
| `npm run db:admin` | Crear el administrador inicial |
| `npm run db:cleanup` | Limpiar sesiones vencidas e invitados expirados |
| `npm run check` | Verificar la sintaxis de `src/app.js` y `src/server.js` |
| `npm test` | Ejecutar la suite de pruebas |

Programa `db:cleanup` en tu infraestructura, por ejemplo, cada hora. No se ejecuta automáticamente. Procesa hasta 100 invitados por ejecución e intenta eliminar sus contextos en Dify antes de borrar sus datos locales. Los fallos se reintentan en ejecuciones posteriores.

Antes de operar en producción:

- Mantén `.env` fuera del repositorio y configura los secretos en el servidor.
- Respalda la base antes de aplicar migraciones sobre una instalación existente.
- Configura HTTPS, monitoreo, respaldos y una política de retención de datos.
- Complementa las cuotas con controles antiabuso de infraestructura: una nueva sesión de invitado tiene una cuota individual nueva, sujeta a los límites globales.
- Revisa en Dify posibles contextos huérfanos tras solicitudes de creación sin respuesta.

## ✅ Validación de cambios

```powershell
npm run check
npm test
```

Para validar una instalación completa, comprueba: alta de usuario, cambio obligatorio de contraseña, conversación con seguimiento, historial desde otro navegador, acceso de invitado y suspensión de cuenta. Verifica también que una cuenta no pueda acceder a conversaciones ajenas.

Las pruebas automatizadas no sustituyen una verificación con tu base PostgreSQL y tu aplicación Dify reales. La migración del historial antiguo de `sessionStorage` no está incluida.

---

<div align="center">

**EPISI Assistant** · API REST v2.0.0

[Volver al inicio](#-episi-assistant-api)

</div>
