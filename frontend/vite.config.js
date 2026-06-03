import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';

// HTTP by default — no cert warning, and the camera scanner still works on localhost.
// Need to scan with a phone over the LAN IP? getUserMedia requires HTTPS there, so run:
//   VITE_HTTPS=1 npm run dev   (PowerShell:  $env:VITE_HTTPS=1; npm run dev)
const useHttps = process.env.VITE_HTTPS === '1';

export default defineConfig({
  plugins: [react(), ...(useHttps ? [basicSsl()] : [])],
  server: {
    host: '0.0.0.0',
    https: useHttps,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
});
