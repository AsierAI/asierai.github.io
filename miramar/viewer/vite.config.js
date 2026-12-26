import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    // El visor incluye Three.js completo y los datos se sirven desde /public.
    chunkSizeWarningLimit: 1000,
  },
});
