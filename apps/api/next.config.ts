import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@kairos/shared'],
  poweredByHeader: false,
};

export default nextConfig;
