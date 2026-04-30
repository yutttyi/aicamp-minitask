import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import tailwindcss from 'tailwindcss'
import autoprefixer from 'autoprefixer'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src')
    }
  },
  css: {
    postcss: {
      plugins: [
        tailwindcss({
          content: [
            './index.html',
            './src/**/*.{js,ts,jsx,tsx}',
          ],
          theme: {
            extend: {
              colors: {
                primary: { 50:'#f5f3ff',100:'#ede9fe',200:'#ddd6fe',300:'#c4b5fd',400:'#a78bfa',500:'#8b5cf6',600:'#7c3aed',700:'#6d28d9',800:'#5b21b6',900:'#4c1d95' }
              }
            }
          }
        }),
        autoprefixer()
      ]
    }
  },
  server: {
    port: 3000,
    host: true,
    strictPort: false,
    proxy: {
      // 开发模式：代理到本地后端 (node server/index.js)
      '/api': { target: 'http://localhost:3001', changeOrigin: true, timeout: 30000, proxyTimeout: 30000 }
    },
    // Cloudflare Workers 本地开发模式（wrangler pages dev 时使用）
    // 需要先启动: npx wrangler dev --local --persist-to .wrangler/state
    preview: {
      port: 8788,
      host: true
    }
  }
})
