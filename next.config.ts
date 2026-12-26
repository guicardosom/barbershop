import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  poweredByHeader: false,
  async headers() {
    // No other site may show these pages in a frame, where a press meant for
    // that site could land on a button here. Vercel already sends HSTS.
    const everyPage = [
      { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "X-Content-Type-Options", value: "nosniff" },
    ];
    // The confirmation and manage links hold the customer's private token:
    // never cached, never indexed, and no Referer sent to anything they link to.
    const privatePage = [
      { key: "Cache-Control", value: "no-store" },
      { key: "Referrer-Policy", value: "no-referrer" },
      { key: "X-Robots-Tag", value: "noindex, nofollow" },
    ];
    return [
      { source: "/:path*", headers: everyPage },
      { source: "/book/confirmed/:token", headers: privatePage },
      { source: "/book/manage/:token", headers: privatePage },
      // Staff pages show customer details and new passwords.
      { source: "/staff/:path*", headers: privatePage },
    ];
  },
};

export default nextConfig;
