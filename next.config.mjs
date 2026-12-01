/**
 * نسخة العرض: لا متغيّرات بيئة مطلوبة ولا خادم API — البيانات وهمية في المتصفّح (src/mock).
 * UI demo: no environment variables and no API server are required.
 */

/** @type {import('next').NextConfig} */
const nextConfig = {
  distDir: process.env.NEXT_DIST_DIR || '.next',
  reactStrictMode: true,
  poweredByHeader: false,
  // سقطت الأقسام العامة (14 أكتوبر 2026): الفئات صارت لكل متجر
  async redirects() {
    return [
      { source: '/categories', destination: '/shops', permanent: true },
      { source: '/c/:slug*', destination: '/shops', permanent: true },
      { source: '/admin/categories', destination: '/admin/attributes', permanent: true },
    ];
  },
};
export default nextConfig;
