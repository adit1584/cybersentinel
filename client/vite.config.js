import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    strictPort: true,
    // Same-origin in development, so the auth cookie and SSE work without CORS special cases.
    proxy: { '/api': process.env.API_URL ?? 'http://127.0.0.1:5000' },
  },
});
