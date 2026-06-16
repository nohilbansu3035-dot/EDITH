import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { env } from './env';
import * as schema from '../db/schema';
import { logger } from '../utils/logger';

let client: ReturnType<typeof postgres>;
let db: ReturnType<typeof drizzle<typeof schema>>;

export function getDatabase() {
  if (!db) {
    client = postgres(env.DATABASE_URL, {
      max: 20,
      idle_timeout: 20,
      connect_timeout: 10,
      onnotice: () => {},
    });

    db = drizzle(client, {
      schema,
      logger: env.NODE_ENV === 'development',
    });

    logger.info('Database connection established');
  }
  return db;
}

export async function closeDatabase() {
  if (client) {
    await client.end();
    logger.info('Database connection closed');
  }
}

export type Database = ReturnType<typeof getDatabase>;
