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
    cors: { origin: '*' },
    proxy: {
      // Dev mode: forward /proxy to local clawbber server
      '/proxy': {
        target: 'http://localhost:3848',
        changeOrigin: true,
      },
    },
  },
  build: {
    rollupOptions: {
      input: 'index.html',
    },
  },
});
