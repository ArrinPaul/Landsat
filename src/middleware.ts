import { NextRequest, NextResponse } from 'next/server';
import { SESSION_COOKIE } from '@/lib/jwt';
import { resolveSession } from '@/lib/session';
import { getMaintenance } from '@/lib/system-settings';

// Every feature area requires a signed-in account: visitors must register/log in
// before they can use the dashboard, predictive tools, or crop advisor. Only the
// landing page and the auth pages themselves are reachable anonymously.
const PROTECTED_PREFIXES = [
  '/dashboard',
  '/predict',
  '/crop-advisor',
  '/settings',
  '/onboarding',
  '/admin',
];
const ADMIN_PREFIXES = ['/admin'];
const AUTH_PAGES = ['/login', '/register'];

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Strip any client-supplied identity headers so they can never be trusted downstream.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.delete('x-user-id');
  requestHeaders.delete('x-user-role');

  // Checks the account too, so a revoked session is sent to /login instead of being
  // bounced between /login and a dashboard whose every request fails.
  const session = await resolveSession(request.cookies.get(SESSION_COOKIE)?.value);

  const isProtected = PROTECTED_PREFIXES.some((p) => pathname.startsWith(p));
  const isAdminRoute = ADMIN_PREFIXES.some((p) => pathname.startsWith(p));
  const isAuthPage = AUTH_PAGES.some((p) => pathname.startsWith(p));
  const isMaintenancePage = pathname === '/maintenance';

  if (!isAdminRoute && !isMaintenancePage && !isAuthPage && session?.role !== 'admin') {
    if ((await getMaintenance()).enabled) {
      return NextResponse.redirect(new URL('/maintenance', request.url));
    }
  }

  if (isProtected && !session) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('next', pathname + request.nextUrl.search);
    return NextResponse.redirect(loginUrl);
  }

  if (isAdminRoute && session?.role !== 'admin') {
    return NextResponse.redirect(new URL('/dashboard', request.url));
  }

  if (isAuthPage && session) {
    return NextResponse.redirect(new URL('/dashboard', request.url));
  }

  return NextResponse.next({ request: { headers: requestHeaders } });
}

export const config = {
  runtime: 'nodejs',
  matcher: [
    '/',
    '/maintenance',
    '/dashboard/:path*',
    '/predict/:path*',
    '/crop-advisor/:path*',
    '/settings/:path*',
    '/onboarding/:path*',
    '/admin/:path*',
    '/login',
    '/register',
  ],
};
