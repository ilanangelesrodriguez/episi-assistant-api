import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../src/app.js';
import { readConfig } from '../src/config/env.js';

const config = readConfig({
  DIFY_API_KEY: 'mock',
  API_ACCESS_KEY: 'a'.repeat(40),
  SESSION_SECRET: 's'.repeat(40),
  CORS_ORIGINS: 'https://frontend.example',
});

test('rutas HTTP, health y autenticación de servicio', async (t) => {
  const queries = [];
  const db = {
    async query(sql) {
      queries.push(sql);
      return { rows: [] };
    },
  };
  const app = createApp({
    db,
    c: config,
    dify: {
      async send() {
        throw new Error('Dify no debe invocarse en esta prueba');
      },
    },
  });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;

  const root = await fetch(base);
  assert.equal(root.status, 200);
  assert.deepEqual(await root.json(), {
    success: true,
    data: { name: 'EPISI Assistant API', version: '2.0.0' },
  });

  const health = await fetch(`${base}/api/v1/health`);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), {
    success: true,
    data: { status: 'ok' },
  });
  assert.deepEqual(queries, ['SELECT 1']);

  const unauthorized = await fetch(`${base}/api/v1/auth/guest`, {
    method: 'POST',
  });
  assert.equal(unauthorized.status, 401);
  assert.equal((await unauthorized.json()).error.code, 'SERVICE_AUTH');

  const missing = await fetch(`${base}/api/v1/missing`, {
    headers: { Authorization: `Bearer ${config.accessKey}` },
  });
  assert.equal(missing.status, 404);
});
