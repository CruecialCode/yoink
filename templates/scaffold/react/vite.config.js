import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// assets/ is the public folder, so a slot's file is served at /<slot path> in dev and copied
// into the build as is.
export default defineConfig({
  plugins: [react()],
  publicDir: 'assets',
  server: { host: '127.0.0.1', port: 4173, strictPort: true },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true },
});
