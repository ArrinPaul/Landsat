import type { NextResponse } from 'next/server';
import { SESSION_COOKIE, signSession, verifySession, type SessionPayload } from '@/lib/jwt';
import { collection } from '@/lib/db';

/**
 * Verifies a token AND the account behind it. Role and email come from the
 * database, so disabling or demoting someone, or changing their password, takes
 * effect on their next request instead of when the token expires.
 * Fails closed: if the account cannot be read, there is no session.
 */
export async function resolveSession(token: string | undefined): Promise<SessionPayload | null> {
  const claims = token ? await verifySession(token) : null;
  if (!claims) return null;

  try {
    const user = await (
      await collection('users')
    ).findOne(
      { _id: claims.userId },
      { projection: { email: 1, role: 1, disabled: 1, session_version: 1 } }
    );
    if (!user || user.disabled || user.session_version !== claims.sessionVersion) return null;
    return { ...claims, email: user.email, role: user.role };
  } catch (error: unknown) {
    console.error('Session lookup failed:', error);
    return null;
  }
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
