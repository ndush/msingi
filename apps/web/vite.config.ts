import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  // Dev proxy to the Spring API (port 8080). VITE_API_PROXY points it elsewhere, e.g. the LAN dev server.
  const target = env.VITE_API_PROXY ?? 'http://localhost:8080';
  return {
    plugins: [react(), tailwindcss()],
    server: {
      proxy: {
        '/api': {
          target,
          // The server is down or off this network: answer 502, not Vite's bare 500, so the app says so.
          configure: (proxy) => proxy.on('error', (_err, _req, res) => {
            if ('writeHead' in res && !res.headersSent) res.writeHead(502).end();
          }),
        },
      },
    },
    test: { environment: 'jsdom', setupFiles: ['./src/test-setup.ts'] },
  };
});
