import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { emailSchema } from '@/lib/account-schemas';
import { parseBody } from '@/lib/api';
import { getAuthContext } from '@/lib/auth';
import { recordAccountEvent } from '@/lib/profile-store';
import { withinRateLimit } from '@/lib/rate-limit';
import { getSupabase } from '@/lib/supabase';

const emailUpdateSchema = z.object({
  newEmail: emailSchema,
  currentPassword: z.string().min(1).max(200),
});

const UNIQUE_VIOLATION = '23505';

export async function PATCH(req: Request) {
  const auth = await getAuthContext();
  if (auth.userId === 'anonymous') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const parsed = await parseBody(req, emailUpdateSchema);
  if ('response' in parsed) return parsed.response;
  const { newEmail, currentPassword } = parsed.data;

  if (!(await withinRateLimit(`reauth:${auth.userId}`, 10, 15 * 60))) {
    return NextResponse.json({ error: 'Too many attempts. Try again later.' }, { status: 429 });
  }

  const supabase = getSupabase();
  const { data: user } = await supabase
    .from('users')
    .select('id, password_hash')
    .eq('id', auth.userId)
    .maybeSingle();
  if (!user) {
    return NextResponse.json({ error: 'Account not found' }, { status: 404 });
  }
  if (!(await bcrypt.compare(currentPassword, user.password_hash))) {
    return NextResponse.json({ error: 'Current password is incorrect' }, { status: 401 });
  }

  const { error: updateError } = await supabase
    .from('users')
    .update({ email: newEmail })
    .eq('id', auth.userId);
  if (updateError?.code === UNIQUE_VIOLATION) {
    return NextResponse.json({ error: 'That email is already in use' }, { status: 409 });
  }
  if (updateError) {
    return NextResponse.json({ error: 'Failed to update email' }, { status: 500 });
  }

  await recordAccountEvent(auth.userId, 'email_changed');

  // No new cookie needed: the session reads the email from the database.
  return NextResponse.json({ success: true, email: newEmail });
}
