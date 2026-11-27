import pg from 'pg';
export function pool() {
  if (!process.env.DATABASE_URL) throw Error('DATABASE_URL requerida');
  return new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    enableChannelBinding: true,
    max: 12,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000,
  });
}
export async function tx(db, fn) {
  const c = await db.connect();
  try {
    await c.query('BEGIN');
    const out = await fn(c);
    await c.query('COMMIT');
    return out;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
