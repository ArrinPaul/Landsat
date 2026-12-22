import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { newPasswordSchema } from '@/lib/account-schemas';
import { parseBody } from '@/lib/api';
import { getAuthContext } from '@/lib/auth';
import { recordAccountEvent } from '@/lib/profile-store';
import { withinRateLimit } from '@/lib/rate-limit';
import { setSessionCookie } from '@/lib/session';
import { getSupabase } from '@/lib/supabase';

const passwordUpdateSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: newPasswordSchema,
});

export async function PATCH(req: Request) {
  const auth = await getAuthContext();
  if (auth.userId === 'anonymous') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const parsed = await parseBody(req, passwordUpdateSchema);
  if ('response' in parsed) return parsed.response;
  const { currentPassword, newPassword } = parsed.data;

  if (!(await withinRateLimit(`reauth:${auth.userId}`, 10, 15 * 60))) {
    return NextResponse.json({ error: 'Too many attempts. Try again later.' }, { status: 429 });
  }

  const supabase = getSupabase();
  const { data: user } = await supabase
    .from('users')
    .select('id, email, role, password_hash, session_version')
    .eq('id', auth.userId)
    .maybeSingle();
  if (!user) {
    return NextResponse.json({ error: 'Account not found' }, { status: 404 });
  }
  if (!(await bcrypt.compare(currentPassword, user.password_hash))) {
    return NextResponse.json({ error: 'Current password is incorrect' }, { status: 401 });
  }

  // Raising the version signs out every other device.
  const sessionVersion = user.session_version + 1;
  const { error: updateError } = await supabase
    .from('users')
    .update({ password_hash: await bcrypt.hash(newPassword, 10), session_version: sessionVersion })
    .eq('id', auth.userId);
  if (updateError) {
    return NextResponse.json({ error: 'Failed to update password' }, { status: 500 });
  }

  await recordAccountEvent(auth.userId, 'password_changed');

  const response = NextResponse.json({ success: true });
  await setSessionCookie(response, {
    userId: user.id,
    email: user.email,
    role: user.role,
    sessionVersion,
  });
  return response;
}
