import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { emailSchema, newPasswordSchema } from '@/lib/account-schemas';
import { parseBody } from '@/lib/api';
import { recordAccountEvent } from '@/lib/profile-store';
import { clientIp, withinRateLimit } from '@/lib/rate-limit';
import { setSessionCookie } from '@/lib/session';
import { collection, isDuplicate } from '@/lib/db';

const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: emailSchema,
  password: newPasswordSchema,
});

export async function POST(req: Request) {
  try {
    const parsed = await parseBody(req, registerSchema);
    if ('response' in parsed) return parsed.response;
    const { name, email, password } = parsed.data;

    if (!(await withinRateLimit(`register:ip:${clientIp(req.headers)}`, 10, 60 * 60))) {
      return NextResponse.json(
        { error: 'Too many new accounts from this network. Please try again later.' },
        { status: 429 }
      );
    }

    const userId = crypto.randomUUID();
    try {
      await (
        await collection('users')
      ).insertOne({
        _id: userId,
        name,
        email,
        password_hash: await bcrypt.hash(password, 10),
        role: 'viewer',
        disabled: false,
        session_version: 0,
        onboarding_completed: false,
        onboarding_step: 0,
        created_at: new Date(),
        last_login_at: null,
      });
    } catch (error: unknown) {
      // The database's unique rule decides, so two simultaneous sign-ups cannot both win.
      if (!isDuplicate(error)) throw error;
      return NextResponse.json({ error: 'User already exists' }, { status: 409 });
    }

    await recordAccountEvent(userId, 'signup');

    const response = NextResponse.json({ success: true, message: 'Registered successfully' });
    await setSessionCookie(response, { userId, email, role: 'viewer', sessionVersion: 0 });
    return response;
  } catch (err) {
    console.error('API /register error:', err);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
