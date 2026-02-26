import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@even/g2-lib': resolve(__dirname, 'src/g2-lib'),
    },
  },
  server: {
    host: true,
    proxy: {
      // Dev mode: proxy /v1 to local clawbber server (for OpenClaw)
      '/v1': 'http://localhost:3848',
    },
  },
  build: {
    rollupOptions: {
      input: {
        main: 'index.html',
        settings: 'settings.html',
      },
    },
  },
});
