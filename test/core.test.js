import test from 'node:test';
import assert from 'node:assert/strict';
import { readConfig, isReady } from '../src/config/env.js';
import { createSession, readSession } from '../src/services/session.js';
import { sendChat, validateMessage } from '../src/services/chat.js';
import {
  createDifyClient,
  mapProviderError,
  normalizeResponse,
} from '../src/services/dify.js';
import { openapi } from '../src/docs/openapi.js';
const config = readConfig({
  DIFY_API_KEY: 'mock-dify-key',
  API_ACCESS_KEY: 'a'.repeat(40),
  SESSION_SECRET: 's'.repeat(40),
  DIFY_TIMEOUT_MS: '1000',
});
const id = '123e4567-e89b-12d3-a456-426614174000';
const response = {
  answer: 'Respuesta de prueba',
  conversation_id: id,
  message_id: id,
  created_at: 1700000000,
  metadata: {
    retriever_resources: [
      {
        document_name: 'reserva_matricula.md',
        segment_id: 's1',
        score: 0.9,
        content: 'no exponer fragmento',
      },
    ],
  },
};
test('configuración y secretos independientes', () => {
  assert.equal(isReady(config), true);
  assert.equal(isReady(readConfig({})), false);
  assert.equal(isReady({ ...config, accessKey: config.sessionSecret }), false);
  assert.throws(() => readConfig({ DIFY_TIMEOUT_MS: '100000' }));
});
test('valida preguntas y continuidad', () => {
  assert.equal(validateMessage({ query: ' hola ' }).query, 'hola');
  for (const body of [
    { query: ' ' },
    { query: 'x'.repeat(2001) },
    { query: 'hola', user: 'otro' },
    { query: 'hola', conversationId: id },
    { query: 'hola', conversationId: 'mal' },
  ])
    assert.throws(() => validateMessage(body), { status: 400 });
});
test('sesión firmada, manipulación y vencimiento', () => {
  const s = createSession(config.sessionSecret, 0);
  assert.equal(readSession(s.token, config.sessionSecret, 1000).user, s.user);
  assert.throws(() => readSession(s.token + 'x', config.sessionSecret, 1000), {
    code: 'INVALID_SESSION',
  });
  assert.throws(
    () => readSession(s.token, config.sessionSecret, 8 * 86400000),
    { code: 'INVALID_SESSION' },
  );
});
test('Dify: cuerpo, cabecera, fuentes y continuidad', async () => {
  const calls = [];
  const dify = createDifyClient(config, async (url, opts) => {
    calls.push({ url, opts, body: JSON.parse(opts.body) });
    return Response.json(response);
  });
  const a = await sendChat({ query: 'Reserva de matrícula' }, config, dify);
  const b = await sendChat(
    {
      query: '¿Y cuánto?',
      conversationId: a.conversationId,
      sessionToken: a.sessionToken,
    },
    config,
    dify,
  );
  assert.equal(calls[0].url, 'https://api.dify.ai/v1/chat-messages');
  assert.equal(calls[0].opts.headers.Authorization, 'Bearer mock-dify-key');
  assert.deepEqual(calls[0].body.inputs, {});
  assert.equal(calls[0].body.response_mode, 'blocking');
  assert.equal(calls[0].body.conversation_id, '');
  assert.equal(calls[1].body.conversation_id, id);
  assert.equal(calls[0].body.user, calls[1].body.user);
  assert.equal(a.sessionToken, b.sessionToken);
  assert.deepEqual(a.sources, [
    { document: 'reserva_matricula.md', segmentId: 's1', score: 0.9 },
  ]);
});
test('429, credenciales upstream y conversación inexistente', async () => {
  const dify = createDifyClient(config, async () =>
    Response.json(
      { message: 'RESOURCE_EXHAUSTED secret upstream' },
      { status: 429, headers: { 'Retry-After': '15' } },
    ),
  );
  await assert.rejects(dify.send({ query: 'hola', user: id }), {
    status: 429,
    retryAfter: '15',
  });
  assert.equal(mapProviderError(401, {}, null).status, 503);
  assert.equal(
    mapProviderError(404, { code: 'conversation_not_exists' }, null).status,
    404,
  );
  assert.equal(
    mapProviderError(400, { message: 'quota exceeded' }, null).status,
    429,
  );
});
test('timeout y error de red', async () => {
  const client = createDifyClient(config, async () => {
    throw new DOMException('timeout', 'TimeoutError');
  });
  await assert.rejects(client.send({ query: 'hola', user: id }), {
    status: 504,
  });
  const offline = createDifyClient(config, async () => {
    throw new Error('network');
  });
  await assert.rejects(offline.send({ query: 'hola', user: id }), {
    status: 502,
  });
});
test('respuesta incompleta y fuentes ausentes', () => {
  assert.throws(() => normalizeResponse({ answer: 'hola' }), { status: 502 });
  assert.deepEqual(
    normalizeResponse({ ...response, metadata: undefined }).sources,
    [],
  );
});
test('contrato OpenAPI contiene autorización y ejemplos', () => {
  assert.equal(openapi.openapi, '3.0.3');
  assert.equal(openapi.components.securitySchemes.BearerAuth.scheme, 'bearer');
  assert.ok(openapi.paths['/api/v1/chat/messages'].post.responses[429]);
});
