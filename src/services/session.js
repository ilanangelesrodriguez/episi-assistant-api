import { randomUUID, createHmac, timingSafeEqual } from 'node:crypto';
import { ApiError } from '../errors.js';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value) => typeof value === 'string' && UUID.test(value);
const signature = (payload, secret) =>
  createHmac('sha256', secret).update(payload).digest('base64url');
export function safeEqual(a, b) {
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
export function createSession(secret, now = Date.now()) {
  const user = randomUUID();
  const exp = Math.floor(now / 1000) + 7 * 86400;
  const payload = Buffer.from(JSON.stringify({ user, exp })).toString(
    'base64url',
  );
  return { user, token: `${payload}.${signature(payload, secret)}` };
}
export function readSession(token, secret, now = Date.now()) {
  try {
    if (typeof token !== 'string' || token.length > 512) throw new Error();
    const [payload, sig, ...rest] = token.split('.');
    if (
      !payload ||
      !sig ||
      rest.length ||
      !safeEqual(sig, signature(payload, secret))
    )
      throw new Error();
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (
      !isUuid(data.user) ||
      !Number.isInteger(data.exp) ||
      data.exp <= Math.floor(now / 1000)
    )
      throw new Error();
    return { user: data.user, token };
  } catch {
    throw new ApiError(
      400,
      'INVALID_SESSION',
      'Sesión inválida o vencida. Inicia una nueva conversación.',
    );
  }
}
