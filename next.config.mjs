/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  distDir: process.env.NEXT_DIST_DIR || ".next-phase3",
  experimental: { cpus: 1 },
};
export default nextConfig;
