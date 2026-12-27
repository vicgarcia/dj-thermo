import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'

const alias = {
  '@shared': resolve(import.meta.dirname, 'src/shared'),
  '@core': resolve(import.meta.dirname, 'src/core'),
  '@pipeline': resolve(import.meta.dirname, 'src/pipeline'),
  '@files': resolve(import.meta.dirname, 'src/files'),
}

export default defineConfig({
  main: {
    resolve: { alias },
    // the app, and the dj-thermo command (out/main/cli.js), which runs without electron's api
    build: {
      rollupOptions: {
        input: {
          index: resolve(import.meta.dirname, 'src/main/index.ts'),
          cli: resolve(import.meta.dirname, 'src/cli/index.ts'),
        },
      },
    },
  },
  preload: {
    resolve: { alias },
    // sandboxed preloads must be a single CommonJS file
    build: { rollupOptions: { output: { format: 'cjs', entryFileNames: '[name].cjs' } } },
  },
  renderer: {
    resolve: { alias },
    plugins: [react()],
    worker: { format: 'es' },
    // pre-bundle ORT so the first sam worker load in dev doesn't trigger a page reload
    optimizeDeps: { include: ['onnxruntime-web/webgpu'] },
  },
})
