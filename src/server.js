import { config } from './config.js';
import { pool } from './db.js';
import { createApp } from './app.js';
const c = config(),
  db = pool();
await db.query('SELECT 1 FROM episi.users LIMIT 1');
const app = createApp({ db, c });
const server = app.listen(c.port, () =>
  console.log(`EPISI API: http://localhost:${c.port}`),
);
for (const sig of ['SIGINT', 'SIGTERM'])
  process.on(sig, () =>
    server.close(() => db.end().then(() => process.exit(0))),
  );
