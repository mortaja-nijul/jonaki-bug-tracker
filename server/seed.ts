import { config } from './config';
import { pool } from './db';
import { fillDemoData } from './demo-data';
import { migrate } from './migrate';

/** Fills an empty database with demo data. A database that already has users is left alone. */
if (!config.demoMode) throw new Error('Demo data is only for DEMO_MODE=true.');
const password = process.env.DEMO_PASSWORD;
if (!password) throw new Error('Set DEMO_PASSWORD in .env.');
await migrate();
if ((await pool.query('SELECT 1 FROM users LIMIT 1')).rowCount) {
  console.log('The database already has users. Nothing was changed.');
} else {
  await fillDemoData(password);
  console.log('Demo data is ready. The demo logins are listed at /api/demo-logins.');
}
await pool.end();
