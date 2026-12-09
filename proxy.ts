import { NextRequest, NextResponse } from 'next/server'

/**
 * Runs before every request (Next.js 16 "proxy", formerly middleware).
 * Strict security headers for the whole admin app, and the requested path for the sign-in redirect.
 */
const isDev = process.env.NODE_ENV === 'development'
const SUPABASE = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/$/, '')

const CSP = [
  "default-src 'self'",
  // Next.js needs inline bootstrap scripts; dev also needs eval for fast refresh
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  // product photos / banners (Supabase storage) and the 2FA QR code (data: SVG)
  `img-src 'self' data: blob: https:`,
  "media-src 'self' https:",
  "font-src 'self'",
  `connect-src 'self' https://*.ingest.us.sentry.io${SUPABASE ? ` ${SUPABASE}` : ''}${isDev ? ' ws:' : ''}`,
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isDev ? [] : ['upgrade-insecure-requests']),
].join('; ')

const HEADERS: Record<string, string> = {
  'Content-Security-Policy': CSP,
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'Cache-Control': 'no-store, max-age=0',
  ...(isDev ? {} : { 'Strict-Transport-Security': 'max-age=63072000; includeSubDomains; preload' }),
}

// the live admin answers only on its own address (ADMIN_HOST); Vercel's extra *.vercel.app names redirect there
const ADMIN_HOST = (process.env.ADMIN_HOST || '').trim().toLowerCase()
const LIVE = process.env.VERCEL_ENV === 'production'

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl
  const host = (request.headers.get('host') || '').toLowerCase()
  if (LIVE && ADMIN_HOST && host !== ADMIN_HOST) {
    const to = new URL(request.nextUrl.pathname + request.nextUrl.search, `https://${ADMIN_HOST}`)
    return NextResponse.redirect(to, { status: 308, headers: HEADERS })
  }
  const isApi = pathname.startsWith('/api/')
  if (isApi) {
    const len = Number(request.headers.get('content-length') || 0)
    if (len > 8 * 1024 * 1024) return new NextResponse('Request too large', { status: 413, headers: HEADERS })
  }
  // lets the sign-in gate send a signed-out visitor back to the page they asked for (always overwritten here)
  const forwarded = new Headers(request.headers)
  forwarded.set('x-admin-path', isApi ? '' : pathname)
  const response = NextResponse.next({ request: { headers: forwarded } })
  for (const [k, v] of Object.entries(HEADERS)) response.headers.set(k, v)
  return response
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
}
