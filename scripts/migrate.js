import { readFile } from 'node:fs/promises';
import { pool, tx } from '../src/db.js';
const db = pool();
try {
  await tx(db, async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(77332601)');
    await c.query(
      await readFile(new URL('../sql/001.sql', import.meta.url), 'utf8'),
    );
  });
  console.log('Migración EPISI aplicada.');
} finally {
  await db.end();
}
