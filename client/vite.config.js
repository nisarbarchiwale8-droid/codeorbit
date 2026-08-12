import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // Proxy the backend through this same origin so only one port needs to be
    // reachable from the browser (matters when the dev server is viewed through
    // a tunnel/preview panel that forwards a single port).
    proxy: {
      '/api': { target: 'http://localhost:4000', changeOrigin: true },
      '/socket.io': { target: 'http://localhost:4000', changeOrigin: true, ws: true },
      '/apps': { target: 'http://localhost:4000', changeOrigin: true, ws: true }
    }
  }
});
