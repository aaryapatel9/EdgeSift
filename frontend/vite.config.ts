import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: { '/api': mode === 'e2e' ? 'http://127.0.0.1:18009' : 'http://127.0.0.1:8000' },
  },
}))
