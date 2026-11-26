/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // the dashboard is never embedded, indexed or cached; headers are set in proxy.ts for every response
  images: { unoptimized: true },
}

export default nextConfig
