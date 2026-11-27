import { randomBytes, createHash, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
const derive = promisify(scrypt);
export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
export const fail = (status, code, message) => {
  throw new ApiError(status, code, message);
};
export const hashToken = (t) => createHash('sha256').update(t).digest('hex');
export const newToken = () => randomBytes(32).toString('base64url');
export const equal = (a, b) =>
  timingSafeEqual(Buffer.from(hashToken(a)), Buffer.from(hashToken(b)));
export const uuid = (v) =>
  typeof v === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export function password(p) {
  if (typeof p !== 'string' || p.length < 12 || p.length > 128)
    fail(
      400,
      'INVALID_PASSWORD',
      'La contraseña debe tener entre 12 y 128 caracteres.',
    );
  return p;
}
export async function hashPassword(p) {
  password(p);
  const salt = randomBytes(16).toString('hex');
  const key = await derive(p, salt, 64, {
    N: 32768,
    r: 8,
    p: 1,
    maxmem: 64 * 1024 * 1024,
  });
  return `scrypt$${salt}$${key.toString('hex')}`;
}
export async function verifyPassword(p, stored) {
  if (typeof p !== 'string' || p.length > 128) return false;
  const [alg, salt, key] = String(stored || '').split('$');
  const valid =
    alg === 'scrypt' &&
    /^[0-9a-f]{32}$/.test(salt || '') &&
    /^[0-9a-f]{128}$/.test(key || '');
  const actual = await derive(
    p,
    valid ? salt : '00000000000000000000000000000000',
    64,
    { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 },
  );
  return valid && timingSafeEqual(actual, Buffer.from(key, 'hex'));
}
export function email(v) {
  const s = typeof v === 'string' ? v.trim().toLowerCase() : '';
  if (
    s.length > 254 ||
    !/^\S+@[^\s@]+\.[^\s@]+$/.test(s) ||
    s.split('@').length !== 2
  )
    fail(400, 'INVALID_EMAIL', 'Correo inválido.');
  return s;
}
export function name(v) {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!s || s.length > 120)
    fail(400, 'INVALID_NAME', 'Nombre requerido (hasta 120 caracteres).');
  return s;
}
export function publicUser(u) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    active: u.active,
    mustChangePassword: u.must_change_password,
    createdAt: u.created_at,
  };
}
export async function count(db, bucket, period, limit) {
  const r = await db.query(
    'INSERT INTO episi.counters(bucket,period,count) VALUES($1,$2,1) ON CONFLICT(bucket,period) DO UPDATE SET count=episi.counters.count+1 WHERE episi.counters.count<$3 RETURNING count',
    [bucket, period, limit],
  );
  if (!r.rowCount)
    fail(
      429,
      'RATE_LIMIT',
      'Límite de solicitudes alcanzado. Intenta más tarde.',
    );
}
export const day = () => new Date().toISOString().slice(0, 10);
export const minute = () => new Date().toISOString().slice(0, 16);
