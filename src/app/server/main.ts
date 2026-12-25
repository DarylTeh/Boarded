import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderVideo } from '../../renderer/render';
import { createApp } from './app';

const projectRoot = fileURLToPath(new URL('../../..', import.meta.url));
const envFile = resolve(projectRoot, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

/** Opens the OAuth consent page in the system browser, without a shell. */
function openExternal(url: string): void {
  if (!url.startsWith('https://')) return;
  const [command, args] =
    process.platform === 'win32'
      ? ['rundll32', ['url.dll,FileProtocolHandler', url]]
      : [process.platform === 'darwin' ? 'open' : 'xdg-open', [url]];
  const child = spawn(command as string, args as string[], { detached: true, stdio: 'ignore' });
  child.on('error', () => console.error('Could not open the system browser'));
  child.unref();
}

const { server } = createApp({
  projectRoot,
  dataDir: resolve(projectRoot, process.env['BOARDED_DATA_DIR'] || '.boarded-data'),
  env: process.env,
  openExternal,
  renderVideo,
});
const port = Number(process.env['BOARDED_PORT']) || 8787;
server.listen(port, '127.0.0.1', () => console.log(`BOARDED server on http://127.0.0.1:${port}`));
