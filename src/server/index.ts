import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';

export function startServer(
  port = Number(process.env.PORT ?? 3000),
  host = process.env.HOST ?? '127.0.0.1',
  dataDir?: string
) {
  const dirname = path.dirname(fileURLToPath(import.meta.url));
  const rootDir = path.resolve(dirname, '..', '..');
  const { app } = createApp({
    dataDir: dataDir ?? path.join(rootDir, 'data'),
    publicDir: path.join(rootDir, 'public'),
    assetsDir: path.join(rootDir, 'assets'),
    promptPath: path.join(rootDir, 'prompts', 'staff-medical-system-prompt.md')
  });

  return app.listen(port, host, () => {
    console.log(`VENUS server listening on http://${host}:${port}`);
  });
}

const isEntrypoint = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntrypoint) {
  startServer();
}
