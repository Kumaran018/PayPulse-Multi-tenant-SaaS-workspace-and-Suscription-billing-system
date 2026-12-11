import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

function launch(name, cwd) {
  const child = spawn(npmCmd, ['run', 'dev'], {
    cwd: join(__dirname, cwd),
    stdio: 'inherit',
    shell: isWin,
  });

  child.on('exit', (code) => {
    if (code !== null && code !== 0) {
      console.error(`[${name}] exited with code ${code}`);
    }
  });

  return child;
}

console.log('Starting PayPulse backend (port 8000) and frontend (port 5173)...');
const backend = launch('backend', 'backend');
const frontend = launch('frontend', 'frontend');

function shutdown() {
  backend.kill();
  frontend.kill();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
