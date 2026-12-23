import type { NextResponse } from 'next/server';
import { SESSION_COOKIE, signSession, verifySession, type SessionPayload } from '@/lib/jwt';
import { getSupabase } from '@/lib/supabase';

/**
 * Verifies a token AND the account behind it. Role and email come from the
 * database, so disabling or demoting someone, or changing their password, takes
 * effect on their next request instead of when the token expires.
 * Fails closed: if the account cannot be read, there is no session.
 */
export async function resolveSession(token: string | undefined): Promise<SessionPayload | null> {
  const claims = token ? await verifySession(token) : null;
  if (!claims) return null;

  const { data: user, error } = await getSupabase()
    .from('users')
    .select('email, role, disabled, session_version')
    .eq('id', claims.userId)
    .maybeSingle();
  if (error) {
    console.error('Session lookup failed:', error.message);
    return null;
  }
  if (!user || user.disabled || user.session_version !== claims.sessionVersion) return null;

  return { ...claims, email: user.email, role: user.role };
}

export async function setSessionCookie(
  response: NextResponse,
  session: SessionPayload
): Promise<void> {
  response.cookies.set({
    name: SESSION_COOKIE,
    value: await signSession(session),
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 7 * 24 * 60 * 60,
  });
}
