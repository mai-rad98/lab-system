import path from 'node:path';
import { env, isProd } from '../config/env';
import { connectDb, disconnectDb } from '../db/connect';
import { DEMO_PASSWORD, seedDemoLab, seedReference, seedSuperAdmin } from './seedData';

/**
 * Usage: npm run seed            → reference data + super-admin + demo lab
 *        npm run seed -- --no-demo → reference data + super-admin only
 * Reference CSVs are read from REFERENCE_DATA_DIR (default: <repo>/docs).
 */
async function main() {
  const dataDir = process.env.REFERENCE_DATA_DIR ?? path.resolve(process.cwd(), '../../docs');
  const withDemo = !process.argv.includes('--no-demo');
  if (isProd && withDemo)
    throw new Error('Refusing to create demo accounts in production; pass --no-demo');

  await connectDb(env.MONGODB_URI);
  console.log(`Reading reference data from ${dataDir}`);
  await seedReference(dataDir);

  if (env.SEED_SUPERADMIN_EMAIL && env.SEED_SUPERADMIN_PASSWORD) {
    await seedSuperAdmin(env.SEED_SUPERADMIN_EMAIL, env.SEED_SUPERADMIN_PASSWORD);
  } else {
    console.log('SEED_SUPERADMIN_EMAIL/PASSWORD not set: skipping super-admin');
  }

  if (withDemo) {
    await seedDemoLab(dataDir);
    console.log(`\nDemo logins use password: ${DEMO_PASSWORD}`);
  }
  await disconnectDb();
}

main().catch(async (err) => {
  console.error(err);
  await disconnectDb().catch(() => {});
  process.exit(1);
});
