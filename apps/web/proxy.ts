/**
 * Page gate proxy (SESSION "private access"). In the invite-only configuration
 * (NEXT_PUBLIC_REQUIRE_AUTH=true) every page except the public landing page
 * and the auth doors redirects to /login without a session; on the public
 * site (the default) the gate is off and only the feature-flag redirects run. UX gating only: the marker cookie carries no secret and
 * proves nothing; every byte of member DATA still requires a bearer token at
 * the API. Static assets (any dotted path), _next internals, and Next data
 * requests are excluded by the matcher so the landing page's own audio/images
 * keep streaming.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { disabledRoutePrefixes, flags } from '@/lib/flags';

const GATE_COOKIE = 'sma_session';

/** The only pages a signed-out visitor may see. */
const PUBLIC_PATHS = new Set(['/', '/login', '/register', '/admin/login']);

const CANONICAL_ORIGIN = 'https://qaraamigen.com';
const PRODUCTION_VERCEL_HOST = 'somali-music-archive.vercel.app';

/**
 * Local demo switch: with NEXT_PUBLIC_GATE_BYPASS=1 in a development build the
 * gate stands open, so the transcribe page can be shown without the API and
 * its databases running. Ignored in production builds.
 */
const GATE_BYPASS =
  process.env.NODE_ENV === 'development' && process.env['NEXT_PUBLIC_GATE_BYPASS'] === '1';

function extractHostname(request: NextRequest): string {
  const raw = request.headers.get('host') ?? request.nextUrl.hostname;
  return (raw.toLowerCase().split(':')[0] ?? '').trim();
}

function withHostSeoHeaders(response: NextResponse, hostname: string): NextResponse {
  if (hostname.endsWith('.vercel.app')) {
    response.headers.set('X-Robots-Tag', 'noindex, nofollow');
  }
  return response;
}

export function proxy(request: NextRequest): NextResponse {
  const { pathname, search } = request.nextUrl;
  const hostname = extractHostname(request);

  // Consolidate Google authority on qaraamigen.com: permanently redirect the
  // default Vercel production alias for safe browser/crawler requests, while
  // keeping API calls working and marking preview *.vercel.app hosts noindex.
  if (
    hostname === PRODUCTION_VERCEL_HOST &&
    (request.method === 'GET' || request.method === 'HEAD') &&
    !pathname.startsWith('/api/')
  ) {
    const target = new URL(`${pathname}${search}`, CANONICAL_ORIGIN);
    return NextResponse.redirect(target, 308);
  }

  // Sections switched off by feature flags go home, whatever the session.
  if (disabledRoutePrefixes().some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    const home = request.nextUrl.clone();
    home.pathname = '/';
    home.search = '';
    return withHostSeoHeaders(NextResponse.redirect(home), hostname);
  }
  // Public site (NEXT_PUBLIC_REQUIRE_AUTH=false): no gate at all. The
  // member-only pages are already in the disabled prefixes above.
  if (!flags.requireAuth) return withHostSeoHeaders(NextResponse.next(), hostname);
  if (GATE_BYPASS) return withHostSeoHeaders(NextResponse.next(), hostname);
  if (PUBLIC_PATHS.has(pathname)) return withHostSeoHeaders(NextResponse.next(), hostname);
  if (request.cookies.has(GATE_COOKIE)) return withHostSeoHeaders(NextResponse.next(), hostname);

  const url = request.nextUrl.clone();
  url.pathname = '/login';
  url.search = `next=${encodeURIComponent(pathname + request.nextUrl.search)}`;
  return withHostSeoHeaders(NextResponse.redirect(url), hostname);
}

export const config = {
  // Skip _next internals and anything with a file extension (static assets).
  matcher: ['/((?!_next|.*\\..*).*)'],
};
