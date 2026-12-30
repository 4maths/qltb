import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  base: '/admin/',
  plugins: [react()],
  server: {
    port: 5173,
    // Khi phát triển, web gọi /api và /qr qua Vite nên không cần cấu hình CORS.
    proxy: {
      '/api': process.env.API_URL ?? 'http://localhost:3000',
      '/qr': process.env.API_URL ?? 'http://localhost:3000',
    },
  },
});
