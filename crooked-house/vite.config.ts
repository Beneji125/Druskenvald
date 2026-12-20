import { defineConfig } from 'vite';

// Built into ../docs/crooked-house/ so GitHub Pages (which serves /docs)
// publishes it next to the lore site. Relative base so it works under any
// Pages path.
export default defineConfig({
  base: './',
  build: {
    outDir: '../docs/crooked-house',
    emptyOutDir: true,
    target: 'es2022',
    chunkSizeWarningLimit: 2500,
    assetsInlineLimit: 0,
  },
  server: { port: 5173, host: true },
});
