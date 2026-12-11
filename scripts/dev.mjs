// Local development in one command (README): MongoDB without Docker (unless one is already
// listening), the fictitious seed the first time, the API and the web app. Ctrl+C stops it all.
//   npm run dev
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { connect } from 'node:net';
import { parseEnv } from 'node:util';

if (!existsSync('.env')) {
  console.error('Falta el fichero .env. Créalo con:  cp .env.example .env');
  process.exit(1);
}
// Only read here: the children load .env themselves. Passing it on would hand PORT (the API's) to
// `ng serve` too.
const dotenv = parseEnv(readFileSync('.env', 'utf8'));

const windows = process.platform === 'win32';
const dbUrl = new URL(dotenv.MONGO_URI ?? 'mongodb://127.0.0.1:27017');
const dbPort = Number(dbUrl.port || 27017);
const children = [];
let stopping = false;

/** Runs `npm run <script>` with its output prefixed, and remembers it to stop it later. */
function start(label, script, env = {}) {
  const child = spawn(`npm run ${script}`, {
    shell: true,
    detached: !windows,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const prefix = (chunk) =>
    chunk
      .toString()
      .split(/\r?\n/)
      .filter((line) => line.trim() !== '')
      .forEach((line) => console.log(`[${label}] ${line}`));
  child.stdout.on('data', prefix);
  child.stderr.on('data', prefix);
  child.on('exit', (code) => {
    if (!stopping) {
      console.log(`[${label}] terminó (código ${code ?? '?'}); se para todo.`);
      stop(1);
    }
  });
  children.push(child);
  return child;
}

const portOpen = (port) =>
  new Promise((resolve) => {
    const socket = connect({ host: '127.0.0.1', port });
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => resolve(false));
  });

async function waitForPort(port, seconds) {
  for (let i = 0; i < seconds; i++) {
    if (await portOpen(port)) return true;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  return false;
}

function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (child.exitCode !== null || child.pid === undefined) continue;
    // npm runs each script through a shell: stop the whole process tree.
    if (windows)
      spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    else process.kill(-child.pid, 'SIGTERM');
  }
  process.exit(code);
}
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));

if (await portOpen(dbPort)) {
  console.log(`[db] Ya hay un MongoDB en el puerto ${dbPort}: se usa ese.`);
} else {
  start('db', 'dev:db', { DEV_DB_PORT: String(dbPort) });
  if (!(await waitForPort(dbPort, 90))) {
    console.error(`[db] MongoDB no responde en el puerto ${dbPort}.`);
    stop(1);
  }
}

// Fictitious data, only when the database is empty.
const seed = spawnSync('npm run seed:dev', { shell: true, encoding: 'utf8' });
const seedOutput = `${seed.stdout}${seed.stderr}`;
if (seed.status === 0) {
  console.log(seedOutput.slice(seedOutput.indexOf('Datos ficticios')).trim());
} else if (seedOutput.includes('no está vacía')) {
  console.log('[seed] La base de datos ya tiene datos: no se vuelven a crear.');
} else {
  console.error(seedOutput);
  stop(1);
}

start('api', 'dev:backend');
start('web', 'dev:frontend');
console.log('\nAbre http://localhost:4200 cuando [web] diga que está lista. Ctrl+C para parar.\n');
