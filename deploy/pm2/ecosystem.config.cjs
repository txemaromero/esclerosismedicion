// pm2 configuration for the classic deployment without Docker (docs/DESPLIEGUE.md, D-075).
//   pm2 start deploy/pm2/ecosystem.config.cjs     first start
//   pm2 reload esclerosismedicion-api            update without interrupting the service
//
// Cluster mode with ONE instance: `pm2 reload` starts the new process and only then stops the old
// one, so an update does not interrupt the service; a single instance keeps the in-memory rate
// limiting exact (D-032).
const { readFileSync } = require('node:fs');
const { parseEnv } = require('node:util');

const APP_DIR = process.env.APP_DIR ?? '/opt/esclerosismedicion';
// Secrets live outside the code, readable only by the service user (chmod 600).
const ENV_FILE = process.env.ENV_FILE ?? '/etc/esclerosismedicion/backend.env';

module.exports = {
  apps: [
    {
      name: 'esclerosismedicion-api',
      cwd: APP_DIR,
      script: 'apps/backend/dist/server.js',
      exec_mode: 'cluster',
      instances: 1,
      env: { ...parseEnv(readFileSync(ENV_FILE, 'utf8')), NODE_ENV: 'production' },
      // The API closes gracefully in up to 10 s (server.ts); give it a little more.
      kill_timeout: 12_000,
      listen_timeout: 20_000,
      max_memory_restart: '512M',
      time: true,
    },
  ],
};
