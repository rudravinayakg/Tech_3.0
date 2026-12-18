import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const proxyConfig = {
  '/api': {
    target: 'http://127.0.0.1:5000',
    changeOrigin: true
  },
  '/socket.io': {
    target: 'http://127.0.0.1:5000',
    ws: true,
    changeOrigin: true
  }
};

export default defineConfig({
  base: process.env.GITHUB_ACTIONS === 'true' ? '/Tech_3.0/' : (process.env.VITE_BASE_PATH || '/'),
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
    proxy: proxyConfig
  },
  preview: {
    host: true,
    port: 4173,
    proxy: proxyConfig
  }
});
