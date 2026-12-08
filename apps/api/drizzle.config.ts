import { defineConfig } from 'drizzle-kit';

if (process.env.NODE_ENV !== 'production') {
  try {
    process.loadEnvFile('../../.env.development');
  } catch {}
}

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: {
    url: process.env.DATABASE_URL ?? '',
  },
});
