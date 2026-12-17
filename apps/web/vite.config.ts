import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const proxy = { '/api': { target: process.env.API_URL ?? 'http://127.0.0.1:4310', ws: true } };

export default defineConfig({
  plugins: [react()],
  server: { port: 5310, strictPort: true, proxy },
  preview: { port: 5310, strictPort: true, proxy },
});
