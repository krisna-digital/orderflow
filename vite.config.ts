import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// Untuk GitHub Pages (https://USER.github.io/REPO/) set VITE_BASE_PATH=/REPO/
// Untuk custom domain atau root domain set VITE_BASE_PATH=/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const base = env.VITE_BASE_PATH || '/krisna-order-flow/'
  return {
    base,
    plugins: [react()],
    build: { target: 'es2020', sourcemap: false },
    test: { environment: 'node', include: ['tests/**/*.test.ts'], testTimeout: 60000 },
  }
})
