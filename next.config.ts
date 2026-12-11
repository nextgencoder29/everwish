import type { NextConfig } from "next";

// Sent with every response. The CSP only sets the directives that need no
// per-request nonce, so static and partially prerendered pages keep working.
const securityHeaders = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  poweredByHeader: false,
  images: {
    // Artwork only. The tree's link-preview card is already a finished PNG and is shown
    // unoptimized: on Vercel the optimizer can't fetch a dynamic route as its source.
    localPatterns: [{ pathname: "/assets/**", search: "" }],
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  // The tree image route reads the artwork and fonts from disk.
  outputFileTracingIncludes: {
    "/tree/[username]/[slug]/image": ["./public/assets/**/*", "./assets/fonts/*.woff"],
  },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
