import { join } from 'node:path';
import type { NextConfig } from 'next';

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
];

// The browser calls the API on this same origin, so session cookies stay SameSite=Strict.
const apiOrigin = process.env.API_INTERNAL_URL ?? 'http://127.0.0.1:3001';

// The container image (apps/web/Dockerfile) sets NEXT_OUTPUT=standalone: a self-contained
// server with only the files it needs. Other builds keep the default output for `next start`.
const isStandalone = process.env.NEXT_OUTPUT === 'standalone';

const nextConfig: NextConfig = {
  ...(isStandalone && {
    output: 'standalone',
    // Trace dependencies from the workspace root, where npm hoists node_modules.
    outputFileTracingRoot: join(__dirname, '../..'),
  }),
  poweredByHeader: false,
  reactStrictMode: true,
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${apiOrigin}/api/:path*` }];
  },
};

export default nextConfig;
