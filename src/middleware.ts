import { NextRequest, NextResponse } from 'next/server';
import { SESSION_COOKIE, verifySession } from '@/lib/jwt';
import { getSupabase } from '@/lib/supabase';

// Every feature area requires a signed-in account: visitors must register/log in
// before they can use the dashboard, predictive tools, or crop advisor. Only the
// landing page and the auth pages themselves are reachable anonymously.
const PROTECTED_PREFIXES = ['/dashboard', '/settings', '/onboarding', '/admin'];
const ADMIN_PREFIXES = ['/admin'];
const AUTH_PAGES = ['/login', '/register'];

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Strip any client-supplied identity headers so they can never be trusted downstream.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.delete('x-user-id');
  requestHeaders.delete('x-user-role');

  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const session = token ? await verifySession(token) : null;

  const isProtected = PROTECTED_PREFIXES.some((p) => pathname.startsWith(p));
  const isAdminRoute = ADMIN_PREFIXES.some((p) => pathname.startsWith(p));
  const isAuthPage = AUTH_PAGES.some((p) => pathname.startsWith(p));
  const isMaintenancePage = pathname === '/maintenance';
  const isApiRoute = pathname.startsWith('/api');

  if (
    !isAdminRoute &&
    !isApiRoute &&
    !isMaintenancePage &&
    !isAuthPage &&
    session?.role !== 'admin'
  ) {
    let maintenanceMode = false;
    try {
      const { data, error } = await getSupabase()
        .from('system_settings')
        .select('maintenance_mode')
        .eq('id', 1)
        .single();
      if (!error) {
        maintenanceMode = Boolean(data?.maintenance_mode);
      }
    } catch {
      // Fail open: if the Supabase query throws (network failure, missing
      // env vars, timeout, etc.), never let it crash the middleware and
      // take down every matched route. Treat it as maintenance_mode=false.
      maintenanceMode = false;
    }
    if (maintenanceMode) {
      return NextResponse.redirect(new URL('/maintenance', request.url));
    }
  }

  if (isProtected && !session) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('next', pathname);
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
  matcher: [
    '/',
    '/maintenance',
    '/dashboard/:path*',
    '/settings/:path*',
    '/onboarding/:path*',
    '/admin/:path*',
    '/login',
    '/register',
  ],
};
