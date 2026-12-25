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
  async headers() {
    // The confirmation and manage links hold the customer's private token:
    // never cached, never indexed, and no Referer sent to anything they link to.
    const privatePage = [
      { key: "Cache-Control", value: "no-store" },
      { key: "Referrer-Policy", value: "no-referrer" },
      { key: "X-Robots-Tag", value: "noindex, nofollow" },
    ];
    return [
      { source: "/book/confirmed/:token", headers: privatePage },
      { source: "/book/manage/:token", headers: privatePage },
      // Staff pages show customer details and new passwords.
      { source: "/staff/:path*", headers: privatePage },
    ];
  },
};

export default nextConfig;
