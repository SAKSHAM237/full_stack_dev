import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';

export default defineConfig(({ mode }) => {
  const enableHttps = mode === 'https' || process.env.VITE_HTTPS === 'true';

  const proxyConfig = {
    '/graphql': {
      target: 'http://127.0.0.1:4000',
      changeOrigin: true,
    },
    '/health': {
      target: 'http://127.0.0.1:4000',
      changeOrigin: true,
    },
  };

  return {
    plugins: [react(), ...(enableHttps ? [basicSsl()] : [])],
    server: {
      port: 5173,
      host: true,
      proxy: proxyConfig,
    },
    preview: {
      port: 5173,
      host: true,
      proxy: proxyConfig,
    },
    build: {
      sourcemap: false,
      chunkSizeWarningLimit: 1300,
      rollupOptions: {
        output: {
          manualChunks: {
            three: ['three'],
            astronomy: ['astronomy-engine'],
            leaflet: ['leaflet', 'react-leaflet'],
            apollo: ['@apollo/client', 'graphql'],
            catalogs: ['./src/data/stars.json', './src/data/dsos.json', './src/data/minorBodies.json', './src/data/constellations.json'],
          },
        },
      },
    },
  };
});
