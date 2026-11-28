import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { getToken } from 'next-auth/jwt';
import { BUSINESS_CREATE_PATH } from './lib/registerBusiness';

const LOCALE_COOKIE = 'rafiki_locale';

function allowedBrowserOrigins(request: NextRequest) {
  const origins = new Set([request.nextUrl.origin]);

  for (const value of [process.env.NEXTAUTH_URL, process.env.CORS_ALLOWED_ORIGINS]) {
    for (const candidate of value?.split(',') ?? []) {
      try {
        origins.add(new URL(candidate.trim()).origin);
      } catch {
        // Ignore empty or malformed optional configuration values.
      }
    }
  }

  return origins;
}

function withCors(response: NextResponse, origin: string | null) {
  if (origin) {
    response.headers.set('Access-Control-Allow-Origin', origin);
    response.headers.set('Access-Control-Allow-Credentials', 'true');
    response.headers.set('Vary', 'Origin');
  }
  return response;
}

export async function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;

  if (pathname.startsWith('/api/')) {
    const origin = request.headers.get('origin');
    if (origin && !allowedBrowserOrigins(request).has(origin)) {
      return NextResponse.json(
        { error: 'Requests from this origin are not allowed.' },
        { status: 403 },
      );
    }

    if (request.method === 'OPTIONS') {
      const response = new NextResponse(null, { status: 204 });
      response.headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      response.headers.set('Access-Control-Allow-Headers', 'Content-Type, X-Client-Source, X-Session-Token');
      response.headers.set('Access-Control-Max-Age', '86400');
      return withCors(response, origin);
    }

    // Native Flutter requests do not carry a browser Origin. Protected app
    // routes authenticate with X-Session-Token; web routes use the session cookie.
    return withCors(NextResponse.next(), origin);
  }

  // Old bookmarks: /en/... or /sw/... -> same path without prefix, locale saved in cookie
  const seg = pathname.split('/')[1];
  if (seg === 'en' || seg === 'sw') {
    const stripped =
      pathname.replace(new RegExp(`^/${seg}(?=/|$)`), '') || '/';
    const url = request.nextUrl.clone();
    url.pathname = stripped;
    const res = NextResponse.redirect(url);
    res.cookies.set(LOCALE_COOKIE, seg, { path: '/', sameSite: 'lax' });
    return res;
  }

  const token = await getToken({
    req: request,
    secret: process.env.NEXTAUTH_SECRET,
  });
  const roles = Array.isArray(token?.roles) ? token.roles as string[] : token?.role ? [token.role as string] : [];
  const hasRole = (role: string) => roles.includes(role);

  const isPublicBusinessDetails =
    /^\/businesses\/[^/]+$/.test(pathname) &&
    pathname !== '/businesses/pending';
  const isPublicRoute =
    pathname === '/' ||
    pathname.startsWith('/search') ||
    pathname.startsWith('/nearby') ||
    pathname.startsWith('/rafiki-status') ||
    isPublicBusinessDetails ||
    pathname.startsWith('/signin') ||
    pathname.startsWith('/signup') ||
    pathname.startsWith('/terms') ||
    pathname.startsWith('/privacy') ||
    pathname.startsWith('/reset-password') ||
    pathname.startsWith('/error-404') ||
    pathname.startsWith('/account/privacy');

  // Deny by default: if route is not explicitly public, login is required.
  if (!isPublicRoute && !token) {
    if (pathname.startsWith('/business-create')) {
      const url = new URL('/signup', request.url);
      url.searchParams.set('callbackUrl', BUSINESS_CREATE_PATH);
      return NextResponse.redirect(url);
    }

    const url = new URL('/signin', request.url);
    url.searchParams.set('callbackUrl', encodeURI(request.url));
    return NextResponse.redirect(url);
  }

  if (token && hasRole('BUSINESS_OWNER') && !hasRole('AGENT') && !hasRole('ADMIN')) {
    const isAlreadyOnBusinessRoute =
      pathname.startsWith('/business-dashboard') ||
      pathname.startsWith('/business-instructions') ||
      pathname.startsWith('/business-create') ||
      pathname.startsWith('/business-my-businesses') ||
      pathname.startsWith('/business-status') ||
      pathname.startsWith('/businessowner-dashboard') ||
      pathname.startsWith('/account');

    const isPublicConsumerRoute =
      pathname.startsWith('/search') ||
      pathname.startsWith('/nearby') ||
      pathname.startsWith('/rafiki-status') ||
      pathname.startsWith('/terms') ||
      pathname.startsWith('/privacy') ||
      isPublicBusinessDetails;

    if (
      pathname === '/' ||
      (!isAlreadyOnBusinessRoute && !isPublicConsumerRoute && !pathname.startsWith('/api/'))
    ) {
      return NextResponse.redirect(
        new URL('/business-dashboard', request.url)
      );
    }
  }

  const isAdminRoute =
    pathname.startsWith('/dashboard') ||
    pathname.startsWith('/users') ||
    pathname.startsWith('/agents') ||
    pathname === '/businesses' ||
    pathname === '/businesses/pending' ||
    pathname === '/businesses/approval-logs' ||
    pathname.startsWith('/bundles') ||
    pathname.startsWith('/categories') ||
    pathname.startsWith('/payments') ||
    pathname.startsWith('/app-expenses') ||
    pathname.startsWith('/sms') ||
    pathname.startsWith('/system-logs') ||
    pathname.startsWith('/regions') ||
    pathname.startsWith('/districts') ||
    pathname.startsWith('/wards') ||
    pathname.startsWith('/streets') ||
    pathname === '/profile';

  const isBusinessOwnerRoute =
    pathname.startsWith('/business-dashboard') ||
    pathname.startsWith('/business-instructions') ||
    pathname.startsWith('/business-create') ||
    pathname.startsWith('/business-my-businesses') ||
    pathname.startsWith('/business-status');

  if (pathname.startsWith('/agent-dashboard') && !hasRole('AGENT')) {
    return NextResponse.redirect(new URL('/signin', request.url));
  }

  if (isAdminRoute) {
    if (!token || !hasRole('ADMIN')) {
      const url = new URL('/signin', request.url);
      url.searchParams.set('callbackUrl', encodeURI(request.url));
      return NextResponse.redirect(url);
    }
  }

  if (isBusinessOwnerRoute) {
    if (!token || !hasRole('BUSINESS_OWNER')) {
      if (!token && pathname.startsWith('/business-create')) {
        const url = new URL('/signup', request.url);
        url.searchParams.set('callbackUrl', BUSINESS_CREATE_PATH);
        return NextResponse.redirect(url);
      }
      const url = new URL('/signin', request.url);
      url.searchParams.set('callbackUrl', encodeURI(request.url));
      return NextResponse.redirect(url);
    }
  }

  if (pathname === '/' && token && hasRole('ADMIN')) {
    return NextResponse.redirect(new URL('/dashboard', request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\..*).*)',
  ],
};
