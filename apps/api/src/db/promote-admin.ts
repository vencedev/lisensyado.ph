import { eq } from 'drizzle-orm';
import { createDatabase } from './index.js';
import { users } from './schema.js';

if (process.env.NODE_ENV !== 'production') {
  try {
    process.loadEnvFile('../../.env.development');
  } catch {}
}

const email = process.argv[2]?.trim().toLowerCase();
if (!email) {
  throw new Error('Usage: node dist/db/promote-admin.js <email>');
}

const url = process.env.DATABASE_URL;
if (!url) {
  throw new Error('DATABASE_URL is required');
}

const { db, pool } = createDatabase(url);
try {
  const [updated] = await db
    .update(users)
    .set({ role: 'admin' })
    .where(eq(users.email, email))
    .returning({ id: users.id, email: users.email, role: users.role });
  if (!updated) {
    throw new Error(`No user found with email: ${email}`);
  }
  console.log('Promoted:', updated);
} finally {
  await pool.end();
}
