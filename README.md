# EPISI Assistant API — 2.0

Implementación independiente basada en la arquitectura de `episi-assistant-api` (Express 5, Node 22, Dify). Sustituye el código compartido y los tokens por conversación por cuentas administradas y sesiones opacas persistentes. No es un export completo de la rama original: se reemplazaron rutas, módulos de sesión y documentación. No se modificó GitHub.

## Inicio local (PowerShell)

```powershell
npm install
Copy-Item .env.example .env
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Edita `.env`: coloca una conexión Neon **nueva y directa** (host sin `-pooler`), con TLS; coloca la clave aleatoria anterior como `API_ACCESS_KEY`, conserva `DIFY_API_KEY` y `DIFY_BASE_URL` de tu instalación, configura `ADMIN_EMAIL`, `ADMIN_NAME` y una contraseña propia de al menos 12 caracteres en `ADMIN_PASSWORD`. No reutilices credenciales compartidas en chats ni subas `.env`. El frontend debe tener la misma clave de servicio, nunca en `NEXT_PUBLIC_*`.

```powershell
npm run db:migrate
npm run db:admin
npm run dev
```

La API escucha en el puerto 3000. `db:migrate` crea el esquema independiente `episi` con tablas users, sessions, conversations, messages, counters. No borra otras tablas. Haz respaldo antes de ejecutar en una base existente. `db:admin` crea un administrador una sola vez para el correo indicado, no modifica cuentas existentes. Elimina `ADMIN_PASSWORD` del archivo después del alta. No hay contraseña inicial predeterminada ni registro público.

## Endpoints (prefijo `/api/v1`)

Todos excepto `/health` requieren `Authorization: Bearer <API_ACCESS_KEY>` de servidor a servidor. Las rutas privadas también requieren `X-EPISI-Session: <token>`; la app Next transforma ese token en cookie HttpOnly. Los tokens no se exponen a JavaScript del navegador.

- `POST /auth/login` con `{email,password}`; `POST /auth/guest` con `{}`. Devuelven sesión al proxy.
- `GET /auth/me`; `POST /auth/logout`; `POST /auth/password` con `{currentPassword,newPassword}`.
- `GET /admin/users?page=1`; `POST /admin/users` con `{name,email,password}`; `PATCH /admin/users/:id` con `{active}`; `POST /admin/users/:id/password` con `{password}`. Solo administrador; las cuentas creadas son usuarios y deben cambiar contraseña al ingresar. Suspender/restablecer revoca sesiones; no se expone contenido de chats al panel.
- `GET /conversations?page=1`; `POST /conversations` con `{}`; `PATCH /conversations/:id` con `{title}`; `DELETE /conversations/:id`.
- `GET /conversations/:id/messages?page=1`; `POST /conversations/:id/messages` con `{query,requestId}` (UUID único). La API comprueba titularidad. La eliminación intenta primero borrar la conversación en Dify.

## Comportamiento

Dify recibe el UUID de usuario de PostgreSQL y su ID de conversación original (no se envían correos). Guarda preguntas y respuestas por separado, con referencias documentales, estados e identificadores. La memoria depende de la configuración de Dify; la app no vuelve a inyectar todo el historial. Un lock por conversación serializa envíos. Una petición exitosa repetida con el mismo requestId devuelve el turno anterior. Ante resultado ambiguo no reenvía automáticamente y bloquea ese chat para evitar desalinear el contexto; conserva su historial para lectura. La configuración usa conexión directa a Neon porque emplea locks de sesión de PostgreSQL.

Invitados: sesión y acceso al historial en el mismo navegador por 24 horas (ajustable), 10 consultas por día UTC. Cerrar sesión revoca la sesión; no hay recuperación ni asociación automática con una cuenta. Usuarios: sesiones por 7 días, 100 consultas por día UTC, historial persistente entre dispositivos. Cuota global por defecto 500 llamadas/día; altas invitadas y login tienen límites adicionales. Estas cuotas son iniciales; no sustituyen protección antiabuso de infraestructura (WAF/CAPTCHA, límites por IP confiable). Una nueva sesión de invitado puede consumir otra cuota individual hasta los límites globales.

Programa `npm run db:cleanup` en tu infraestructura (p. ej. una vez por hora): elimina sesiones vencidas e invitados expirados con sus chats después de intentar borrar sus contextos en Dify. Procesa hasta 100 invitados por ejecución; si Dify falla, vuelve a intentarlo en otra ejecución. No se ejecuta automáticamente. Si una creación de chat en Dify queda sin respuesta, puede existir un contexto huérfano no identificable localmente; revisar en Dify. Ajusta retención de datos, respaldos, TLS, monitoreo y políticas institucionales antes de producción.

## Validación

`npm test` ejecuta pruebas unitarias de hash, tokens y validación; `npm run check` verifica sintaxis. Prueba manual: inicia el backend y frontend, entra como admin, crea una cuenta, inicia sesión y cambia contraseña, crea chat y pregunta de seguimiento, abre otro navegador e inicia la misma cuenta, comprueba historial, prueba invitado y suspensión de la cuenta. Verifica que un usuario no accede al UUID de otro (404). No se ejecutó migración contra Neon real ni Dify real desde esta entrega. No incluye migración del historial antiguo en sessionStorage, ni OpenAPI previo, ni dependencias instaladas.
