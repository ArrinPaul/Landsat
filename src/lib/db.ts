import { MongoClient, type Collection, type Db } from 'mongodb';

export type UserDoc = {
  _id: string;
  name: string;
  email: string;
  password_hash: string;
  role: 'viewer' | 'analyst' | 'admin';
  disabled: boolean;
  /** Raised to sign out every device. */
  session_version: number;
  onboarding_completed: boolean;
  onboarding_step: number;
  created_at: Date;
  last_login_at: Date | null;
};
export type AnalysisJobDoc = {
  _id: string;
  status: 'pending' | 'completed' | 'error';
  input: unknown;
  data?: unknown;
  error?: string;
  created_at: Date;
  completed_at?: Date;
  failed_at?: Date;
};
type Collections = {
  users: UserDoc;
  /** `_id` is the user's id. */
  profiles: { _id: string; updated_at: Date } & Record<string, unknown>;
  user_preferences: { _id: string; preferences: Record<string, unknown>; updated_at: Date };
  user_history: {
    _id: string;
    user_id: string;
    kind: 'dashboard' | 'chat';
    payload: Record<string, unknown>;
    created_at: Date;
  };
  account_events: {
    _id: string;
    user_id: string;
    event_type: string;
    metadata: Record<string, unknown>;
    created_at: Date;
  };
  analysis_jobs: AnalysisJobDoc;
  system_metrics: {
    _id: string;
    metric_type: string;
    provider: string;
    tokens_used: number;
    is_success: boolean;
    error_message?: string;
    metadata?: Record<string, unknown>;
    created_at: Date;
  };
  data_cache: { _id: string; value: unknown; expires_at: Date };
  rate_limits: { _id: string; count: number; expires_at: Date };
  contact_messages: {
    _id: string;
    name: string;
    email: string;
    phone?: string;
    message: string;
    created_at: Date;
  };
  system_settings: {
    _id: 'settings';
    maintenance_mode: boolean;
    maintenance_message: string;
    updated_at: Date;
  };
};

const NINETY_DAYS = 90 * 24 * 60 * 60;

/** Safe to repeat: MongoDB ignores an index that already exists. */
async function createIndexes(db: Db): Promise<void> {
  await Promise.all([
    // Decides who wins when two people sign up with one email at the same moment.
    db.collection('users').createIndex({ email: 1 }, { unique: true }),
    db.collection('users').createIndex({ created_at: -1 }),
    db.collection('user_history').createIndex({ user_id: 1, kind: 1, created_at: -1 }),
    db.collection('account_events').createIndex({ user_id: 1, created_at: -1 }),
    db.collection('account_events').createIndex({ created_at: -1 }),
    db.collection('analysis_jobs').createIndex({ status: 1, created_at: -1 }),
    // MongoDB deletes these by itself, which keeps a small free database from filling up.
    db
      .collection('analysis_jobs')
      .createIndex({ created_at: 1 }, { expireAfterSeconds: NINETY_DAYS }),
    db
      .collection('system_metrics')
      .createIndex({ created_at: 1 }, { expireAfterSeconds: NINETY_DAYS }),
    db.collection('data_cache').createIndex({ expires_at: 1 }, { expireAfterSeconds: 0 }),
    db.collection('rate_limits').createIndex({ expires_at: 1 }, { expireAfterSeconds: 0 }),
  ]);
}

async function connect(): Promise<Db> {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is not set.');
  const client = new MongoClient(uri, {
    ignoreUndefined: true,
    maxPoolSize: 10,
    serverSelectionTimeoutMS: 5_000,
  });
  try {
    const db = client.db(process.env.MONGODB_DB || 'earth_insights');
    await createIndexes(db);
    return db;
  } catch (error) {
    await client.close();
    throw error;
  }
}

// One connection pool for the whole process, also across Next's separate bundles.
const shared = globalThis as { database?: Promise<Db> };

export async function collection<K extends keyof Collections>(
  name: K
): Promise<Collection<Collections[K]>> {
  shared.database ??= connect().catch((error: unknown) => {
    // Try again on the next request.
    shared.database = undefined;
    throw error;
  });
  return (await shared.database).collection<Collections[K]>(name);
}

/** The unique email rule refused the write. */
export const isDuplicate = (error: unknown): boolean =>
  (error as { code?: unknown } | null)?.code === 11000;

/** Renames `_id` to the `id` the pages expect. */
export function withId<T extends { _id: string }>({
  _id,
  ...rest
}: T): Omit<T, '_id'> & {
  id: string;
} {
  return { id: _id, ...rest };
}
