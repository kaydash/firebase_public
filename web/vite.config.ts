import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      input: { main: resolve(__dirname, 'index.html'), probe: resolve(__dirname, 'probe.html'), eval: resolve(__dirname, 'eval.html') },
    },
  },
})
