import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
const proxy = { '/api': 'http://127.0.0.1:5000' }

export default defineConfig({
  server: { proxy },
  preview: { proxy },
  plugins: [react()],
})
