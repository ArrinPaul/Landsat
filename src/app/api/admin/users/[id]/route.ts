import { NextResponse } from 'next/server';
import { z } from 'zod';
import { parseBody } from '@/lib/api';
import { requireAdmin } from '@/lib/require-admin';
import { getSupabase } from '@/lib/supabase';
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

  const supabase = getSupabase();
  const [{ data: user, error }, profile, { data: events }] = await Promise.all([
    supabase
      .from('users')
      .select(
        'id, name, email, role, onboarding_completed, onboarding_step, disabled, created_at, last_login_at'
      )
      .eq('id', id)
      .single(),
    getProfile(id),
    supabase
      .from('account_events')
      .select('id, event_type, metadata, created_at')
      .eq('user_id', id)
      .order('created_at', { ascending: false })
      .limit(25),
  ]);

  if (error || !user) {
    return NextResponse.json({ error: 'User not found' }, { status: 404 });
  }

  return NextResponse.json({ user, profile, events: events ?? [] });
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

  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('users')
    .update(parsed.data)
    .eq('id', id)
    .select('id, name, email, role, disabled')
    .single();

  if (error || !data) {
    return NextResponse.json({ error: 'Failed to update user' }, { status: 500 });
  }

  await recordAccountEvent(id, 'admin_updated_account', {
    changedBy: auth.userId,
    changes: parsed.data,
  });

  return NextResponse.json({ success: true, user: data });
}
