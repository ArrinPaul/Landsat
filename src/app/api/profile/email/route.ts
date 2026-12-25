import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { emailSchema } from '@/lib/account-schemas';
import { parseBody } from '@/lib/api';
import { getAuthContext } from '@/lib/auth';
import { recordAccountEvent } from '@/lib/profile-store';
import { withinRateLimit } from '@/lib/rate-limit';
import { collection, isDuplicate } from '@/lib/db';

const emailUpdateSchema = z.object({
  newEmail: emailSchema,
  currentPassword: z.string().min(1).max(200),
});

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

  const users = await collection('users');
  const user = await users.findOne({ _id: auth.userId });
  if (!user) {
    return NextResponse.json({ error: 'Account not found' }, { status: 404 });
  }
  if (!(await bcrypt.compare(currentPassword, user.password_hash))) {
    return NextResponse.json({ error: 'Current password is incorrect' }, { status: 401 });
  }

  try {
    await users.updateOne({ _id: auth.userId }, { $set: { email: newEmail } });
  } catch (error: unknown) {
    if (!isDuplicate(error)) throw error;
    return NextResponse.json({ error: 'That email is already in use' }, { status: 409 });
  }

  await recordAccountEvent(auth.userId, 'email_changed');

  // No new cookie needed: the session reads the email from the database.
  return NextResponse.json({ success: true, email: newEmail });
}
