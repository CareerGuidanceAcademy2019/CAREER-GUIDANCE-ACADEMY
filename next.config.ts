import type { NextConfig } from "next";

const supabaseUrlEnv = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://craicxwqaygdydtdaxtw.supabase.co';
const supabaseHostname = (() => {
  try {
    return new URL(supabaseUrlEnv).hostname;
  } catch {
    return 'craicxwqaygdydtdaxtw.supabase.co';
  }
})();
const supabaseOrigin = `https://${supabaseHostname}`;

const cspHeader = `
  default-src 'self';
  script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com;
  style-src 'self' 'unsafe-inline' https://fonts.googleapis.com;
  img-src 'self' blob: data: ${supabaseOrigin} https://images.unsplash.com;
  font-src 'self' https://fonts.gstatic.com data:;
  connect-src 'self' ${supabaseOrigin} https://api.supabase.com https://challenges.cloudflare.com;
  frame-src 'self' https://challenges.cloudflare.com https://www.google.com https://maps.google.com;
  frame-ancestors 'none';
  form-action 'self';
  base-uri 'self';
  object-src 'none';
`.replace(/\s{2,}/g, ' ').trim();

const nextConfig: NextConfig = {
  poweredByHeader: false,
  compress: true,
  images: {
    formats: ['image/avif', 'image/webp'],
    remotePatterns: [
      { protocol: 'https', hostname: supabaseHostname },
      { protocol: 'https', hostname: 'images.unsplash.com' },
    ],
  },
  experimental: {
    agentUpgrade: 'security',
    optimizePackageImports: ['lucide-react'],
  },
  allowedDevOrigins: [
    '*.trycloudflare.com',
  ],
  async headers() {
    return [
      {
        source: '/(.*\\.(?:png|jpg|jpeg|svg|webp|ico|woff2|woff))',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=86400, stale-while-revalidate=604800',
          },
        ],
      },
      {
        source: '/(.*)',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: cspHeader,
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(), payment=()',
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
        ],
      },
    ];
  },
};

export default nextConfig;
