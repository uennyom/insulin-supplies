/** @type {import('next').NextConfig} */
const config = {
  output: 'export',
  basePath: process.env.PAGES_BASE_PATH || '',
  trailingSlash: true,
  images: { unoptimized: true },
  poweredByHeader: false,
};

export default config;
