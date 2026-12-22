import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { emailSchema } from '@/lib/account-schemas';
import { parseBody } from '@/lib/api';
import { recordAccountEvent } from '@/lib/profile-store';
import { clientIp, withinRateLimit } from '@/lib/rate-limit';
import { setSessionCookie } from '@/lib/session';
import { getSupabase } from '@/lib/supabase';

const loginSchema = z.object({ email: emailSchema, password: z.string().min(1).max(200) });

const WINDOW_SECONDS = 15 * 60;
// Compared against when the email is unknown, so both cases take equally long.
const DUMMY_HASH = bcrypt.hashSync('no such account', 10);

export async function POST(req: Request) {
  try {
    const parsed = await parseBody(req, loginSchema);
    if ('response' in parsed) return parsed.response;
    const { email, password } = parsed.data;

    const ip = clientIp(req.headers);
    const allowed = await Promise.all([
      withinRateLimit(`login:ip:${ip}`, 50, WINDOW_SECONDS),
      withinRateLimit(`login:email-ip:${email}:${ip}`, 10, WINDOW_SECONDS),
      // Higher, so a stranger cannot easily lock the real owner out.
      withinRateLimit(`login:email:${email}`, 100, WINDOW_SECONDS),
    ]);
    if (allowed.includes(false)) {
      return NextResponse.json(
        { error: 'Too many sign-in attempts. Please wait 15 minutes and try again.' },
        { status: 429, headers: { 'Retry-After': String(WINDOW_SECONDS) } }
      );
    }

    const supabase = getSupabase();
    const { data: user, error } = await supabase
      .from('users')
      .select('id, email, password_hash, role, disabled, session_version')
      .eq('email', email)
      .maybeSingle();
    if (error) throw new Error(error.message);

    const isMatch = await bcrypt.compare(password, user?.password_hash ?? DUMMY_HASH);
    if (!user || !isMatch) {
      if (user) await recordAccountEvent(user.id, 'login_failed');
      return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
    }
    if (user.disabled) {
      return NextResponse.json({ error: 'This account has been disabled' }, { status: 403 });
    }

    await Promise.all([
      supabase.from('users').update({ last_login_at: new Date().toISOString() }).eq('id', user.id),
      recordAccountEvent(user.id, 'login'),
    ]);

    const response = NextResponse.json({ success: true, message: 'Logged in successfully' });
    await setSessionCookie(response, {
      userId: user.id,
      email: user.email,
      role: user.role,
      sessionVersion: user.session_version,
    });
    return response;
  } catch (err) {
    console.error('API /login error:', err);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
