import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const files = [
  'dev.js',
  ...['src', 'test', 'scripts'].flatMap((dir) =>
    readdirSync(dir, { recursive: true })
      .filter((p) => p.endsWith('.js'))
      .map((p) => `${dir}/${p}`),
  ),
];
for (const file of files) {
  const r = spawnSync(process.execPath, ['--check', file], {
    stdio: 'inherit',
  });
  if (r.status !== 0) process.exit(1);
}
console.log(`${files.length} archivos JavaScript verificados.`);
