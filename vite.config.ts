import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    // The dev server must never serve local data, keys or env files.
    fs: {
      deny: ['.env', '.env.*', '*.{key,crt,pem}', '*.db*', '**/.boarded-data/**', '**/.git/**'],
    },
    proxy: { '/api': { target: 'http://127.0.0.1:8787', changeOrigin: false } },
  },
  test: { include: ['tests/{unit,integration}/**/*.test.{ts,tsx}'] },
});
