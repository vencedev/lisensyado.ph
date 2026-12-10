const fs = require('node:fs');
const { parseEnv } = require('node:util');

function loadEnv(filePath) {
  return fs.existsSync(filePath) ? parseEnv(fs.readFileSync(filePath, 'utf8')) : {};
}
module.exports = {
  apps: [
    {
      name: 'nestjs-api',
      cwd: 'apps/api', // Path to your NestJS directory
      script: 'dist/main.js',
      instances: 'max', // Or a fixed number (e.g., 2)
      exec_mode: 'cluster',
      watch: false,
      max_memory_restart: '1G',
      env: {
        ...loadEnv('.env'),
        NODE_ENV: 'production',
        PORT: 4000,
      },
    },
    {
      name: 'nextjs-web',
      cwd: 'apps/web', // Path to your Next.js directory
      script: 'node_modules/next/dist/bin/next',
      args: 'start',
      instances: 'max',
      exec_mode: 'cluster',
      watch: false,
      max_memory_restart: '1G',
      env: {
        ...loadEnv('.env'),
        NODE_ENV: 'production',
        PORT: 3000,
      },
    },
  ],
};
