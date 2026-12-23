import type { NextConfig } from 'next';
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants';

const nextConfig: NextConfig = {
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
