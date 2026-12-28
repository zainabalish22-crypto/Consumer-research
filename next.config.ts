import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const nextConfig: NextConfig = {
  // A separate output folder lets a production build run next to the dev server.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // The embedded development database loads its own files at run time.
  serverExternalPackages: ["@electric-sql/pglite"],
  // The fonts never change under the same address (src/app/fonts.css), so browsers keep them.
  headers: async () => [{ source: "/fonts/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] }],
};

export default createNextIntlPlugin("./src/i18n/request.ts")(nextConfig);
