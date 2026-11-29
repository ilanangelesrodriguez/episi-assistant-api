import { pool } from '../src/db.js';
import { config } from '../src/config.js';
import { createDifyClient } from '../src/dify.js';
const db = pool(),
  dify = createDifyClient(config());
let failed = 0;
try {
  await db.query('DELETE FROM episi.sessions WHERE expires_at<=now()');
  const rows = (
    await db.query(
      "SELECT id FROM episi.users WHERE role='guest' AND guest_expires_at<now()-interval '5 minutes' ORDER BY guest_expires_at LIMIT 100",
    )
  ).rows;
  for (const u of rows) {
    try {
      const chats = (
        await db.query(
          'SELECT dify_id FROM episi.conversations WHERE user_id=$1',
          [u.id],
        )
      ).rows;
      for (const chat of chats)
        if (chat.dify_id) await dify.remove(chat.dify_id, u.id);
      await db.query('DELETE FROM episi.users WHERE id=$1', [u.id]);
    } catch {
      failed++;
    }
  }
  await db.query(
    "DELETE FROM episi.counters WHERE period<to_char(now()-interval '2 days','YYYY-MM-DD')",
  );
  console.log(`Invitados procesados: ${rows.length}; fallos: ${failed}`);
  if (failed) process.exitCode = 1;
} finally {
  await db.end();
}
