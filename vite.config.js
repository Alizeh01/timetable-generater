import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  // No VITE_ prefix: the key stays in the Vite process and never enters the browser bundle.
  const key = loadEnv(mode, process.cwd(), '').GROQ_API_KEY ?? ''
  const proxy = {
    '/api/groq': {
      target: 'https://api.groq.com',
      changeOrigin: true,
      rewrite: (path) => path.replace('/api/groq', '/openai/v1'),
      headers: { Authorization: `Bearer ${key}` },
    },
  }
  return {
    base: './',
    plugins: [react()],
    server: { proxy },
    preview: { proxy },
    test: { include: ['tests/**/*.test.js'] },
  }
})
