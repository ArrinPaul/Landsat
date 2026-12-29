import { NextResponse } from 'next/server';
import { z } from 'zod';
import { parseBody } from '@/lib/api';
import { requireAdmin } from '@/lib/require-admin';
import { collection, withId } from '@/lib/db';
import { getProfile, recordAccountEvent } from '@/lib/profile-store';

const updateSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    role: z.enum(['viewer', 'analyst', 'admin']).optional(),
    disabled: z.boolean().optional(),
    onboarding_completed: z.boolean().optional(),
  })
  .refine((changes) => Object.keys(changes).length > 0, 'Nothing to change');

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireAdmin();
  if ('response' in guard) return guard.response;
  const { id } = await params;

  const [users, accountEvents] = await Promise.all([
    collection('users'),
    collection('account_events'),
  ]);
  const [user, profile, events] = await Promise.all([
    users.findOne({ _id: id }, { projection: { password_hash: 0, session_version: 0 } }),
    getProfile(id),
    accountEvents.find({ user_id: id }).sort({ created_at: -1 }).limit(25).toArray(),
  ]);

  if (!user) {
    return NextResponse.json({ error: 'User not found' }, { status: 404 });
  }

  return NextResponse.json({ user: withId(user), profile, events: events.map(withId) });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireAdmin();
  if ('response' in guard) return guard.response;
  const { auth } = guard;
  const { id } = await params;

  const parsed = await parseBody(req, updateSchema);
  if ('response' in parsed) return parsed.response;

  if (id === auth.userId && parsed.data.role && parsed.data.role !== 'admin') {
    return NextResponse.json({ error: 'You cannot remove your own admin role' }, { status: 400 });
  }
  if (id === auth.userId && parsed.data.disabled) {
    return NextResponse.json({ error: 'You cannot disable your own account' }, { status: 400 });
  }

  const updated = await (
    await collection('users')
  ).findOneAndUpdate(
    { _id: id },
    { $set: parsed.data },
    { returnDocument: 'after', projection: { name: 1, email: 1, role: 1, disabled: 1 } }
  );
  if (!updated) {
    return NextResponse.json({ error: 'User not found' }, { status: 404 });
  }

  await recordAccountEvent(id, 'admin_updated_account', {
    changedBy: auth.userId,
    changes: parsed.data,
  });

  return NextResponse.json({ success: true, user: withId(updated) });
}
