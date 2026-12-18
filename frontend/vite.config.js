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
  base: '/Tech_3.0/',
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
