import type { NextConfig } from 'next';
import path from 'path';

const nextConfig: NextConfig = {
  /* config options here */
  outputFileTracingRoot: __dirname,
  typescript: {
    ignoreBuildErrors: true,
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'placehold.co',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'picsum.photos',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'cdn.d-id.com',
        port: '',
        pathname: '/**',
      },
    ],
  },
  devIndicators: {
    buildActivity: false,
  },
  experimental: {
    serverActions: {
      bodySizeLimit: '10mb', // Increase from default 1mb to 10mb for PDF uploads
    },
  },
  serverExternalPackages: [
    'genkit',
    '@genkit-ai/google-genai',
    'firebase-admin',
    'pdf-parse',
  ],
  // output: 'standalone',
  distDir: '.next',
  webpack: (config) => {
    // LOCAL MODE: with no Firebase keys configured, swap Firebase for in-browser stand-ins
    // (src/local-mocks/firebase). Add real NEXT_PUBLIC_FIREBASE_API_KEY to use Firebase again.
    const localMode = !process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
    const mock = (name: string) => path.resolve(__dirname, `./src/local-mocks/firebase/${name}.ts`);
    config.resolve.alias = {
      ...config.resolve.alias,
      '@': path.resolve(__dirname, './src'),
      ...(localMode
        ? {
            'firebase/app$': mock('app'),
            'firebase/auth$': mock('auth'),
            'firebase/firestore$': mock('firestore'),
            'firebase/analytics$': mock('analytics'),
            'firebase/messaging$': mock('messaging'),
          }
        : {}),
    };
    return config;
  },
};

export default nextConfig;
