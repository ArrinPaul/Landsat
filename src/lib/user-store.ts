import { collection } from '@/lib/db';

export type UserPreferences = {
  language?: string;
  theme?: 'light' | 'dark' | 'system';
  reducedMotion?: boolean;
};

export type UserHistoryItem = {
  id: string;
  createdAt: string;
  kind: 'dashboard' | 'chat';
  payload: Record<string, unknown>;
};

export async function saveUserPreferences(
  userId: string,
  preferences: UserPreferences
): Promise<void> {
  const table = await collection('user_preferences');
  await table.updateOne(
    { _id: userId },
    { $set: { preferences, updated_at: new Date() } },
    { upsert: true }
  );
}

export async function getUserPreferences(userId: string): Promise<UserPreferences | null> {
  const row = await (await collection('user_preferences')).findOne({ _id: userId });
  return (row?.preferences as UserPreferences | undefined) ?? null;
}

export async function appendUserHistory(userId: string, item: UserHistoryItem): Promise<void> {
  await (
    await collection('user_history')
  ).insertOne({
    _id: item.id,
    user_id: userId,
    created_at: new Date(item.createdAt),
    kind: item.kind,
    payload: item.payload,
  });
}

export async function listUserHistory(
  userId: string,
  kind: UserHistoryItem['kind'],
  limit: number
): Promise<UserHistoryItem[]> {
  const rows = await (await collection('user_history'))
    .find({ user_id: userId, kind })
    .sort({ created_at: -1 })
    .limit(limit)
    .toArray();
  return rows.map((row) => ({
    id: row._id,
    createdAt: row.created_at.toISOString(),
    kind: row.kind,
    payload: row.payload,
  }));
}
