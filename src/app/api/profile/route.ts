import { NextResponse } from 'next/server';
import { z } from 'zod';
import { profileFieldsSchema } from '@/lib/account-schemas';
import { parseBody } from '@/lib/api';
import { getAuthContext } from '@/lib/auth';
import { getProfile, recordAccountEvent, upsertProfile } from '@/lib/profile-store';
import { collection, withId } from '@/lib/db';

const profileUpdateSchema = profileFieldsSchema.extend({
  name: z.string().trim().min(2).max(100).optional(),
  avatarUrl: z
    .string()
    .max(2000)
    .url()
    .refine((url) => url.startsWith('https://'), 'Must be an https address')
    .or(z.literal(''))
    .optional(),
});

export async function GET() {
  const auth = await getAuthContext();
  if (auth.userId === 'anonymous') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const users = await collection('users');
  const [user, profile] = await Promise.all([
    users.findOne({ _id: auth.userId }, { projection: { name: 1, email: 1, created_at: 1 } }),
    getProfile(auth.userId),
  ]);

  return NextResponse.json({ user: user && withId(user), profile });
}

export async function PATCH(req: Request) {
  const auth = await getAuthContext();
  if (auth.userId === 'anonymous') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const parsed = await parseBody(req, profileUpdateSchema);
  if ('response' in parsed) return parsed.response;
  const { name, ...profileFields } = parsed.data;

  try {
    if (name) {
      await (await collection('users')).updateOne({ _id: auth.userId }, { $set: { name } });
    }

    const profile = await upsertProfile(auth.userId, profileFields);
    await recordAccountEvent(auth.userId, 'profile_updated', { fields: Object.keys(parsed.data) });
    return NextResponse.json({ success: true, profile });
  } catch (err: any) {
    console.error('Profile update error:', err);
    return NextResponse.json({ error: 'Failed to update profile' }, { status: 500 });
  }
}
