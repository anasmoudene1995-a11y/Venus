import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..', '..');

const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? '127.0.0.1';

const { app } = createApp({
  dataDir: path.join(rootDir, 'data'),
  publicDir: path.join(rootDir, 'public'),
  assetsDir: path.join(rootDir, 'assets'),
  promptPath: path.join(rootDir, 'prompts', 'staff-medical-system-prompt.md')
});

app.listen(port, host, () => {
  console.log(`VENUS server listening on http://${host}:${port}`);
});
