/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Pages you just left come back instantly. Finishing or changing anything refreshes them.
  experimental: { staleTimes: { dynamic: 30, static: 180 }, optimizePackageImports: ["gsap"] },
  headers: async () => [
    {
      source: "/sw.js",
      headers: [
        { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        { key: "Service-Worker-Allowed", value: "/" },
      ],
    },
    {
      // The on-device model and its runtime never change at a given path.
      source: "/ai/:path*",
      headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
    },
    {
      // The "Hey Miimii" listener.
      source: "/hey/:path*",
      headers: [{ key: "Cache-Control", value: "public, max-age=2592000" }],
    },
  ],
};
export default nextConfig;
