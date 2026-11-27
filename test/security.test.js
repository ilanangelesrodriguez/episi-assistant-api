import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hashPassword,
  verifyPassword,
  newToken,
  hashToken,
  email,
  password,
} from '../src/security.js';
test('scrypt: hash único y validación', async () => {
  const p = 'UnaClaveSegura123!';
  const a = await hashPassword(p),
    b = await hashPassword(p);
  assert.notEqual(a, b);
  assert.equal(await verifyPassword(p, a), true);
  assert.equal(await verifyPassword('incorrecta', a), false);
  assert.equal(await verifyPassword(p, null), false);
});
test('tokens y entradas', () => {
  const t = newToken();
  assert.equal(t.length, 43);
  assert.notEqual(t, hashToken(t));
  assert.equal(email(' A@B.pe '), 'a@b.pe');
  assert.throws(() => password('corta'));
});
