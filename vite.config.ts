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
      // Dev mode: forward /proxy to local clawbber server
      '/proxy': 'http://localhost:3848',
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
