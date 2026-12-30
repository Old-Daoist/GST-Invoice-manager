import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const apiDirectory = fileURLToPath(new URL('../', import.meta.url));
const environment = { ...process.env, DATABASE_URL: 'file:./test.db' };
const commands = [
  [new URL('../../../node_modules/prisma/build/index.js', import.meta.url), ['db', 'push', '--force-reset', '--skip-generate']],
  [new URL('../../../node_modules/vitest/vitest.mjs', import.meta.url), ['run']],
];

for (const [scriptUrl, args] of commands) {
  const scriptPath = fileURLToPath(scriptUrl);
  const result = spawnSync(process.execPath, [scriptPath, ...args], {
    cwd: apiDirectory,
    env: environment,
    stdio: 'inherit',
  });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}
