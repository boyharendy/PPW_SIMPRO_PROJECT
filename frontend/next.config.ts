import type { NextConfig } from 'next';

const backendOrigin = (process.env.BACKEND_INTERNAL_URL || 'http://127.0.0.1:8080').replace(/\/$/, '');

const nextConfig: NextConfig = {
  // Mengizinkan akses pengembangan dari localhost, jaringan LAN/Wi-Fi smartphone, dan preview IDE
  allowedDevOrigins: [
    'localhost',
    '127.0.0.1',
    '192.168.56.1',
    '192.168.*.*',
    '10.*.*.*',
    '172.16.*.*',
    '169.254.8.6',
    '169.254.*.*',
  ],
  async rewrites() {
    return [
      {
        source: '/api/v1/:path*',
        destination: `${backendOrigin}/api/v1/:path*`,
      },
    ];
  },
};

export default nextConfig;
