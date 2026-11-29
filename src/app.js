import express from 'express';
import { randomUUID } from 'node:crypto';
import { tx, pool } from './db.js';
import { config } from './config.js';
import { createDifyClient } from './dify.js';
import {
  ApiError,
  fail,
  hashToken,
  newToken,
  equal,
  uuid,
  password,
  hashPassword,
  verifyPassword,
  email,
  name,
  publicUser,
  count,
  day,
  minute,
} from './security.js';
const userColumns = 'id,name,email,role,active,must_change_password,created_at';
const convColumns =
  'id,title,state,created_at AS "createdAt",updated_at AS "updatedAt"';
const msgColumns =
  'id,role,content,sources,status,request_id AS "requestId",created_at AS at';
const validId = (x) => {
  if (!uuid(x)) fail(400, 'INVALID_ID', 'Identificador inválido.');
  return x;
};
const body = (r) => {
  if (!r.body || typeof r.body !== 'object' || Array.isArray(r.body))
    fail(400, 'INVALID_BODY', 'Envía un objeto JSON.');
  return r.body;
};
const one = async (db, sql, p) => (await db.query(sql, p)).rows[0];
export function createApp({ db, c, dify = createDifyClient(c) }) {
  const app = express(),
    api = express.Router();
  app.disable('x-powered-by');
  // Accept browser requests from every origin; protected routes still require authentication.
  app.use((req, res, next) => {
    res.set({
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, HEAD, POST, PATCH, DELETE, OPTIONS',
      'Access-Control-Allow-Headers':
        'Authorization, Content-Type, X-EPISI-Session',
      'Access-Control-Expose-Headers': 'X-Request-Id',
      'Cache-Control': 'no-store',
    });
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });
  app.use((req, res, next) => {
    req.requestId = randomUUID();
    res.set({
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'X-Request-Id': req.requestId,
    });
    next();
  });
  const ok = (res, data, status = 200) =>
    res.status(status).json({ success: true, data });
  app.get('/', (req, res) =>
    ok(res, { name: 'EPISI Assistant API', version: '2.0.0' }),
  );
  app.get('/api/v1/health', async (req, res) => {
    await db.query('SELECT 1');
    ok(res, { status: 'ok' });
  });
  app.use(
    '/api/v1',
    (req, res, next) => {
      const provided = req.get('authorization') || '';
      if (provided.length > 512 || !equal(provided, `Bearer ${c.accessKey}`))
        fail(401, 'SERVICE_AUTH', 'Acceso de servicio denegado.');
      next();
    },
    express.json({ limit: '12kb' }),
    api,
  );
  async function makeSession(db, u) {
    const token = newToken(),
      expiresAt =
        u.role === 'guest'
          ? new Date(u.guest_expires_at)
          : new Date(Date.now() + c.sessionDays * 86400000);
    await db.query(
      'INSERT INTO episi.sessions(token_hash,user_id,expires_at) VALUES($1,$2,$3)',
      [hashToken(token), u.id, expiresAt],
    );
    return { user: publicUser(u), token, expiresAt };
  }
  async function auth(req, res, next) {
    const token = req.get('x-episi-session') || '';
    if (!/^[A-Za-z0-9_-]{43}$/.test(token))
      fail(401, 'UNAUTHORIZED', 'Inicia sesión.');
    const u = await one(
      db,
      `SELECT u.* FROM episi.sessions s JOIN episi.users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now() AND u.active AND (u.guest_expires_at IS NULL OR u.guest_expires_at>now())`,
      [hashToken(token)],
    );
    if (!u) fail(401, 'UNAUTHORIZED', 'Sesión vencida o revocada.');
    req.user = u;
    req.token = token;
    next();
  }
  const ready = (req, res, next) => {
    if (req.user.must_change_password)
      fail(403, 'PASSWORD_CHANGE_REQUIRED', 'Debes cambiar tu contraseña.');
    next();
  };
  const admin = (req, res, next) => {
    if (req.user.role !== 'admin')
      fail(403, 'FORBIDDEN', 'Solo administradores.');
    next();
  };
  api.post('/auth/login', async (req, res) => {
    const b = body(req),
      e = email(b.email);
    await count(db, 'login:global', minute(), 120);
    await count(
      db,
      'login:' + hashToken(e),
      new Date().toISOString().slice(0, 13),
      12,
    );
    const u = await one(db, 'SELECT * FROM episi.users WHERE email=$1', [e]);
    const valid = await verifyPassword(b.password, u?.password_hash);
    if (!valid || !u?.active)
      fail(401, 'INVALID_CREDENTIALS', 'Correo o contraseña incorrectos.');
    const session = await tx(db, async (q) => {
      const locked = await one(
        q,
        'SELECT * FROM episi.users WHERE id=$1 FOR UPDATE',
        [u.id],
      );
      if (!locked?.active || locked.password_hash !== u.password_hash)
        fail(
          401,
          'INVALID_CREDENTIALS',
          'La cuenta cambió. Inicia sesión de nuevo.',
        );
      return makeSession(q, locked);
    });
    ok(res, session);
  });
  api.post('/auth/guest', async (req, res) => {
    await count(db, 'guest:create', minute(), 30);
    await count(db, 'guest:create:daily', day(), c.globalLimit);
    const data = await tx(db, async (q) => {
      const u = await one(
        q,
        "INSERT INTO episi.users(id,name,role,guest_expires_at) VALUES($1,'Invitado','guest',$2) RETURNING *",
        [randomUUID(), new Date(Date.now() + c.guestHours * 3600000)],
      );
      return makeSession(q, u);
    });
    ok(res, data, 201);
  });
  api.get('/auth/me', auth, (req, res) => ok(res, publicUser(req.user)));
  api.post('/auth/logout', auth, async (req, res) => {
    await db.query('DELETE FROM episi.sessions WHERE token_hash=$1', [
      hashToken(req.token),
    ]);
    ok(res, {});
  });
  api.post('/auth/password', auth, async (req, res) => {
    if (req.user.role === 'guest')
      fail(403, 'FORBIDDEN', 'No disponible para invitados.');
    const b = body(req);
    await count(db, 'password:' + req.user.id, minute(), 5);
    if (!(await verifyPassword(b.currentPassword, req.user.password_hash)))
      fail(400, 'INVALID_PASSWORD', 'Contraseña actual incorrecta.');
    const h = await hashPassword(b.newPassword);
    if (await verifyPassword(b.newPassword, req.user.password_hash))
      fail(400, 'INVALID_PASSWORD', 'Elige una contraseña diferente.');
    await tx(db, async (q) => {
      const r = await q.query(
        'UPDATE episi.users SET password_hash=$1,must_change_password=false WHERE id=$2 AND password_hash=$3 AND active',
        [h, req.user.id, req.user.password_hash],
      );
      if (!r.rowCount)
        fail(409, 'CONFLICT', 'La cuenta cambió. Vuelve a iniciar sesión.');
      await q.query(
        'DELETE FROM episi.sessions WHERE user_id=$1 AND token_hash<>$2',
        [req.user.id, hashToken(req.token)],
      );
    });
    ok(res, {});
  });
  api.get('/admin/users', auth, ready, admin, async (req, res) => {
    const page = Math.max(
      1,
      Math.min(100000, Number.parseInt(req.query.page, 10) || 1),
    );
    const r = await db.query(
      `SELECT ${userColumns} FROM episi.users WHERE role<>'guest' ORDER BY created_at DESC,id LIMIT 50 OFFSET $1`,
      [(page - 1) * 50],
    );
    ok(res, r.rows.map(publicUser));
  });
  api.post('/admin/users', auth, ready, admin, async (req, res) => {
    const b = body(req),
      e = email(b.email),
      n = name(b.name),
      h = await hashPassword(b.password);
    const u = await one(
      db,
      `INSERT INTO episi.users(id,name,email,password_hash,role,must_change_password) VALUES($1,$2,$3,$4,'user',true) RETURNING ${userColumns}`,
      [randomUUID(), n, e, h],
    );
    ok(res, publicUser(u), 201);
  });
  api.patch('/admin/users/:id', auth, ready, admin, async (req, res) => {
    const id = validId(req.params.id),
      b = body(req);
    if (typeof b.active !== 'boolean')
      fail(400, 'INVALID_STATUS', 'Estado inválido.');
    const u = await tx(db, async (q) => {
      const row = await one(
        q,
        `UPDATE episi.users SET active=$1 WHERE id=$2 AND role='user' RETURNING ${userColumns}`,
        [b.active, id],
      );
      if (!row) fail(404, 'NOT_FOUND', 'Cuenta no encontrada.');
      if (!b.active)
        await q.query('DELETE FROM episi.sessions WHERE user_id=$1', [id]);
      return row;
    });
    ok(res, publicUser(u));
  });
  api.post(
    '/admin/users/:id/password',
    auth,
    ready,
    admin,
    async (req, res) => {
      const id = validId(req.params.id),
        h = await hashPassword(body(req).password);
      await tx(db, async (q) => {
        const r = await q.query(
          "UPDATE episi.users SET password_hash=$1,must_change_password=true WHERE id=$2 AND role='user'",
          [h, id],
        );
        if (!r.rowCount) fail(404, 'NOT_FOUND', 'Cuenta no encontrada.');
        await q.query('DELETE FROM episi.sessions WHERE user_id=$1', [id]);
      });
      ok(res, {});
    },
  );
  api.use('/conversations', auth, ready);
  async function own(q, req) {
    const id = validId(req.params.id),
      conv = await one(
        q,
        'SELECT * FROM episi.conversations WHERE id=$1 AND user_id=$2',
        [id, req.user.id],
      );
    if (!conv) fail(404, 'NOT_FOUND', 'Conversación no encontrada.');
    return conv;
  }
  api.get('/conversations', async (req, res) => {
    const page = Math.max(
      1,
      Math.min(100000, Number.parseInt(req.query.page, 10) || 1),
    );
    const r = await db.query(
      `SELECT ${convColumns} FROM episi.conversations WHERE user_id=$1 ORDER BY updated_at DESC,id LIMIT 50 OFFSET $2`,
      [req.user.id, (page - 1) * 50],
    );
    ok(res, r.rows);
  });
  api.post('/conversations', async (req, res) => {
    await count(db, 'create:' + req.user.id, day(), 100);
    const r = await one(
      db,
      `INSERT INTO episi.conversations(id,user_id) VALUES($1,$2) RETURNING ${convColumns}`,
      [randomUUID(), req.user.id],
    );
    ok(res, r, 201);
  });
  api.get('/conversations/:id/messages', async (req, res) => {
    const conv = await own(db, req);
    const page = Math.max(
      1,
      Math.min(100000, Number.parseInt(req.query.page, 10) || 1),
    );
    const r = await db.query(
      `SELECT ${msgColumns} FROM episi.messages WHERE conversation_id=$1 ORDER BY seq DESC LIMIT 100 OFFSET $2`,
      [conv.id, (page - 1) * 100],
    );
    ok(res, r.rows.reverse());
  });
  api.patch('/conversations/:id', async (req, res) => {
    const conv = await own(db, req),
      title = name(body(req).title);
    const row = await one(
      db,
      `UPDATE episi.conversations SET title=$1,updated_at=now() WHERE id=$2 AND user_id=$3 RETURNING ${convColumns}`,
      [title, conv.id, req.user.id],
    );
    if (!row) fail(404, 'NOT_FOUND', 'Conversación no encontrada.');
    ok(res, row);
  });
  // A direct PostgreSQL connection is required: session advisory locks serialize turns across replicas.
  async function withLock(req, fn) {
    await own(db, req);
    const q = await db.connect();
    let locked = false,
      broken = false;
    try {
      const r = await one(
        q,
        'SELECT pg_try_advisory_lock(hashtextextended($1,0)) AS locked',
        [req.params.id],
      );
      locked = r.locked;
      if (!locked) fail(409, 'BUSY', 'Hay una consulta en curso.');
      return await fn(q, await own(q, req));
    } finally {
      if (locked)
        try {
          await q.query('SELECT pg_advisory_unlock(hashtextextended($1,0))', [
            req.params.id,
          ]);
        } catch {
          broken = true;
        }
      q.release(broken);
    }
  }
  api.delete('/conversations/:id', async (req, res) => {
    await withLock(req, async (q, conv) => {
      if (conv.dify_id) await dify.remove(conv.dify_id, req.user.id);
      await q.query('DELETE FROM episi.conversations WHERE id=$1', [conv.id]);
    });
    ok(res, {});
  });
  api.post('/conversations/:id/messages', async (req, res) => {
    const b = body(req),
      requestId = validId(b.requestId),
      query = typeof b.query === 'string' ? b.query.trim() : '';
    if (!query || query.length > 2000)
      fail(400, 'INVALID_QUERY', 'Escribe entre 1 y 2000 caracteres.');
    const result = await withLock(req, async (q, conv) => {
      const old = await one(
        q,
        "SELECT content,status FROM episi.messages WHERE conversation_id=$1 AND request_id=$2 AND role='user'",
        [conv.id, requestId],
      );
      if (old) {
        if (old.content !== query)
          fail(
            409,
            'IDEMPOTENCY_CONFLICT',
            'Identificador de solicitud reutilizado.',
          );
        if (old.status === 'complete')
          return (
            await q.query(
              `SELECT ${msgColumns} FROM episi.messages WHERE conversation_id=$1 AND request_id=$2 ORDER BY seq`,
              [conv.id, requestId],
            )
          ).rows;
        fail(
          409,
          'REQUEST_PROCESSED',
          'La solicitud anterior no se puede reenviar automáticamente.',
        );
      }
      if (conv.state === 'uncertain')
        fail(
          409,
          'CONTEXT_UNCERTAIN',
          'El contexto no se pudo confirmar. Inicia un nuevo chat.',
        );
      if (
        await one(
          q,
          "SELECT 1 FROM episi.messages WHERE conversation_id=$1 AND status='pending'",
          [conv.id],
        )
      ) {
        await q.query(
          "UPDATE episi.conversations SET state='uncertain' WHERE id=$1",
          [conv.id],
        );
        await q.query(
          "UPDATE episi.messages SET status='uncertain' WHERE conversation_id=$1 AND status='pending'",
          [conv.id],
        );
        fail(
          409,
          'CONTEXT_UNCERTAIN',
          'Una consulta anterior quedó sin confirmar. Inicia otro chat.',
        );
      }
      await q.query('BEGIN');
      try {
        await count(
          q,
          'chat:' + req.user.id,
          day(),
          req.user.role === 'guest' ? c.guestLimit : c.userLimit,
        );
        await count(q, 'chat:global', day(), c.globalLimit);
        await q.query(
          "INSERT INTO episi.messages(id,conversation_id,role,content,request_id,status) VALUES($1,$2,'user',$3,$4,'pending')",
          [randomUUID(), conv.id, query, requestId],
        );
        await q.query(
          "UPDATE episi.conversations SET title=CASE WHEN title='Nueva conversación' THEN $2 ELSE title END,updated_at=now() WHERE id=$1",
          [conv.id, query.slice(0, 65)],
        );
        await q.query('COMMIT');
      } catch (e) {
        await q.query('ROLLBACK');
        throw e;
      }
      let result;
      try {
        result = await dify.send({
          query,
          user: req.user.id,
          conversationId: conv.dify_id,
        });
      } catch (e) {
        const safe = e.code === 'DIFY_LIMIT' || e.code === 'DIFY_CONFIG';
        await q.query('BEGIN');
        try {
          await q.query(
            'UPDATE episi.messages SET status=$1 WHERE conversation_id=$2 AND request_id=$3',
            [safe ? 'failed' : 'uncertain', conv.id, requestId],
          );
          if (!safe)
            await q.query(
              "UPDATE episi.conversations SET state='uncertain' WHERE id=$1",
              [conv.id],
            );
          await q.query('COMMIT');
        } catch (err) {
          await q.query('ROLLBACK');
          throw err;
        }
        throw e;
      }
      await q.query('BEGIN');
      try {
        await q.query(
          "UPDATE episi.messages SET status='complete' WHERE conversation_id=$1 AND request_id=$2",
          [conv.id, requestId],
        );
        await q.query(
          "INSERT INTO episi.messages(id,conversation_id,role,content,sources,dify_message_id,request_id,status) VALUES($1,$2,'assistant',$3,$4,$5,$6,'complete')",
          [
            randomUUID(),
            conv.id,
            result.answer,
            JSON.stringify(result.sources),
            result.messageId,
            requestId,
          ],
        );
        await q.query(
          'UPDATE episi.conversations SET dify_id=$1,updated_at=now() WHERE id=$2',
          [result.conversationId, conv.id],
        );
        await q.query('COMMIT');
      } catch (e) {
        await q.query('ROLLBACK');
        throw e;
      }
      return (
        await q.query(
          `SELECT ${msgColumns} FROM episi.messages WHERE conversation_id=$1 AND request_id=$2 ORDER BY seq`,
          [conv.id, requestId],
        )
      ).rows;
    });
    ok(res, result);
  });
  app.use((req, res) =>
    res
      .status(404)
      .json({
        success: false,
        error: { code: 'NOT_FOUND', message: 'Ruta no encontrada.' },
      }),
  );
  app.use((e, req, res, next) => {
    if (res.headersSent) return next(e);
    if (e.code === '23505')
      e = new ApiError(
        409,
        'DUPLICATE',
        'Ya existe un registro con esos datos.',
      );
    else if (e.type === 'entity.parse.failed')
      e = new ApiError(400, 'INVALID_JSON', 'JSON inválido.');
    else if (e.type === 'entity.too.large')
      e = new ApiError(413, 'TOO_LARGE', 'Solicitud demasiado grande.');
    if (!(e instanceof ApiError)) {
      console.error({ requestId: req.requestId, code: e.code || 'INTERNAL' });
      e = new ApiError(500, 'INTERNAL', 'Error interno.');
    }
    res
      .status(e.status)
      .json({
        success: false,
        error: { code: e.code, message: e.message },
        requestId: req.requestId,
      });
  });
  return app;
}

// Vercel imports this module directly; initialize once on the first request.
let vercelApp;
export default function handler(req, res, next) {
  vercelApp ??= createApp({ db: pool(), c: config() });
  return vercelApp(req, res, next);
}
