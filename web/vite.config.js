import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
export default defineConfig({
  root: path.resolve(import.meta.dirname),
  plugins: [react()],
  build: { assetsDir: 'static', outDir: path.resolve(import.meta.dirname, 'dist'), emptyOutDir: true, chunkSizeWarningLimit: 2500 },
  server: { port: 5173, proxy: { '/api': 'http://localhost:3000', '/assets/': 'http://localhost:3000', '/mcp': 'http://localhost:3000' } },
});
