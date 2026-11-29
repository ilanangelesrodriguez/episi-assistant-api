import { randomUUID } from 'node:crypto';
import { pool } from '../src/db.js';
import { email, name, hashPassword } from '../src/security.js';
const db = pool();
try {
  const e = email(process.env.ADMIN_EMAIL),
    n = name(process.env.ADMIN_NAME || 'Administrador EPISI'),
    h = await hashPassword(process.env.ADMIN_PASSWORD);
  const r = await db.query(
    "INSERT INTO episi.users(id,name,email,password_hash,role) VALUES($1,$2,$3,$4,'admin') ON CONFLICT(email) DO NOTHING RETURNING id",
    [randomUUID(), n, e, h],
  );
  if (!r.rowCount)
    throw Error('El correo ya existe. No se modificó ninguna cuenta.');
  console.log('Administrador creado. Retira ADMIN_PASSWORD del entorno.');
} finally {
  await db.end();
}
