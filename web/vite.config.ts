import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const letterPath = path.resolve(__dirname, '.headline.letter');
const headlineLetter = fs.existsSync(letterPath)
  ? fs.readFileSync(letterPath, 'utf-8').trim()
  : '';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: {
    __HEADLINE_LETTER__: JSON.stringify(headlineLetter),
  },
  server: {
    port: 5175,
    proxy: {
      '/mta-feed': {
        target: 'https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/mta-feed/, ''),
      },
    },
  },
});
