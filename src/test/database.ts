import { MongoClient } from 'mongodb';
import { beforeEach, vi } from 'vitest';

const uri = process.env.TEST_MONGODB_URI;
if (process.env.CI && !uri)
  throw new Error('CI must run the database tests: set TEST_MONGODB_URI.');

/** False on a machine without a test server; GitHub always runs these tests. */
export const hasDatabase = Boolean(uri);

/** Gives a test file its own empty database on a real MongoDB server. */
export async function openTestDatabase(name: string) {
  vi.stubEnv('MONGODB_URI', uri ?? '');
  vi.stubEnv('MONGODB_DB', `test_${name}`);
  const state = { down: false };
  if (!uri) return { db: null as never, state };
  const db = new MongoClient(uri).db(`test_${name}`);
  beforeEach(async () => {
    state.down = false;
    // Emptied, not dropped, so the unique email rule stays in place.
    for (const { name: table } of await db.listCollections().toArray()) {
      await db.collection(table).deleteMany({});
    }
  });
  return { db, state };
}
