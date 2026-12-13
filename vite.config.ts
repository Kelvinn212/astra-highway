import { defineConfig } from 'vite'
export default defineConfig({
  base: './',
  optimizeDeps: { exclude: ['three/addons/loaders/KTX2Loader.js'] },
  build: {
    target: 'es2022',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/three/build/')) return 'three'
        },
      },
    },
  },
})
