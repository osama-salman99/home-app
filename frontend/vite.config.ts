import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// The Draco decoder the furniture models need, copied from three.js into the build under a folder named after the
// three.js release (/draco/r187/), so the server can let the phone keep it for a year and a library update brings
// a new address. It used to be fetched from Google's servers on first use.
function dracoDecoder(): Plugin {
  const dir = 'node_modules/three/examples/jsm/libs/draco/gltf';
  const rev = JSON.parse(readFileSync('node_modules/three/package.json', 'utf8')).version.split('.')[1];
  return {
    name: 'draco-decoder',
    apply: 'build',
    generateBundle() {
      for (const f of ['draco_wasm_wrapper.js', 'draco_decoder.wasm']) {
        this.emitFile({ type: 'asset', fileName: `draco/r${rev}/${f}`, source: readFileSync(`${dir}/${f}`) });
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), dracoDecoder()],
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
        // The libraries in two files of their own: they change only when a library is updated, so after a release
        // the phone keeps them and fetches only the planner's own code. React and the stores are needed for the
        // first frame; three.js and the 3D helpers (1.1 MB) only for the 3D view, which is built after the opening.
        codeSplitting: {
          groups: [
            { name: 'vendor', test: /node_modules[\\/](react|react-dom|scheduler|zustand)[\\/]/, priority: 2 },
            { name: 'vendor-3d', test: /node_modules/, priority: 1 },
          ],
        },
      },
    },
    // three.js alone is past Vite's 500 kB warning; it is one file the phone keeps for a year.
    chunkSizeWarningLimit: 1600,
  },
});
