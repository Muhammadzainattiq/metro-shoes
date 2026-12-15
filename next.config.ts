import type { NextConfig } from "next";

/**
 * Metro Shoes – Next.js configuration.
 *
 * cacheComponents is deliberately disabled: almost every page in this
 * application shows live stock, prices in the visitor's currency, or account
 * data, so every route is rendered per request (see src/app/layout.tsx).
 */
const nextConfig: NextConfig = {
  cacheComponents: false,
  // better-sqlite3 is a native module and must stay external to the bundle
  // (it is on Next.js' default list, restated here for clarity).
  serverExternalPackages: ["better-sqlite3"],
  poweredByHeader: false,
  images: {
    qualities: [70, 80],
    formats: ["image/avif", "image/webp"],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
      {
        source: "/admin/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
    ];
  },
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
