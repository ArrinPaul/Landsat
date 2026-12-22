import type { NextConfig } from 'next';
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants';

const isDev = process.env.NODE_ENV === 'development';

const contentSecurityPolicy = [
  "default-src 'self'",
  // Next.js inlines its bootstrap scripts; the dev server also needs eval.
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  // Map tiles, Earth Engine thumbnails and user-chosen avatars come from many hosts.
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "media-src 'self' data: blob:",
  `connect-src 'self'${isDev ? ' ws:' : ''}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: contentSecurityPolicy },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), geolocation=(), microphone=(self)' },
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  headers: async () => [{ source: '/:path*', headers: securityHeaders }],
  // react-leaflet's MapContainer (used by the boundary-drawing map) throws "Map container is
  // already initialized" under React 18 Strict Mode's dev-only double-invoked effects - a known
  // react-leaflet limitation, not a bug in this app's code. Strict Mode's extra checks never run
  // in production builds regardless, so this only affects the dev double-render safety net.
  reactStrictMode: false,
};

export default function config(phase: string): NextConfig {
  // Some hosts build with NODE_ENV=development set, which breaks `next build`.
  if (phase !== PHASE_DEVELOPMENT_SERVER) {
    (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
  }
  return nextConfig;
}
