import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'CL - Cầu lông',
    short_name: 'CL',
    start_url: '/buoi',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#0b7a5a',
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
  };
}
