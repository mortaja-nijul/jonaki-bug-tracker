import 'dotenv/config';

const isTest = process.env.NODE_ENV === 'test';
const isProduction = process.env.NODE_ENV === 'production';

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is missing. Copy .env.example to .env first.`);
  return value;
}

export const config = {
  isProduction,
  isTest,
  databaseUrl: required(isTest ? 'TEST_DATABASE_URL' : 'DATABASE_URL'),
  sessionSecret: required('SESSION_SECRET'),
  port: Number(process.env.PORT ?? 4000),
  hashRounds: Number(process.env.HASH_ROUNDS ?? 12), // how slow it is to guess a password; tests use a lower number
  demoMode: process.env.DEMO_MODE === 'true',
};

if (isProduction && config.sessionSecret.startsWith('change-me')) throw new Error('Set a real SESSION_SECRET in production.');

export const rules = {
  loginTries: 5,
  lockMinutes: 15,
  pictureBytes: 2_000_000,
  picturesPerBug: 6,
  resultFileSize: 2_000_000,
  similarFrom: 0.4,      // 0 = nothing in common, 1 = the same words
  staleDays: 7,          // an open bug nobody touched for this long is "forgotten"
};
