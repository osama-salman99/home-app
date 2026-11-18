import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:8230',
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    // preview.html (one piece of furniture on its own) is a development aid: `vite` still serves
    // it locally, but it is left out of the build so the live site doesn't publish it.
    rolldownOptions: {
      input: {
        main: './index.html',
      },
      output: {
        // The libraries (three.js, React, drei) in a file of their own: they change only when a library is
        // updated, so after a release the phone keeps that 1.3 MB and fetches only the planner's own code.
        codeSplitting: {
          groups: [{ name: 'vendor', test: /node_modules/ }],
        },
      },
    },
    // three.js alone is past Vite's 500 kB warning; it is one file the phone keeps for a year.
    chunkSizeWarningLimit: 1600,
  },
});
