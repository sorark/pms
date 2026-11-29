/// <reference types="vitest/config" />
import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import { tanstackRouter } from '@tanstack/router-plugin/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { dedupe } from '../../vite.shared.ts'

/** 第三方库拆分，利于长期缓存 */
const vendor = (name: string, pkgs: string[]) => ({
  name,
  test: new RegExp(`[\\\\/]node_modules[\\\\/](${pkgs.join('|')})[\\\\/]`),
})

export default defineConfig({
  plugins: [
    // 必须在 react() 之前
    tanstackRouter({ target: 'react', autoCodeSplitting: true }),
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, './src') },
    dedupe,
  },
  server: {
    port: 5173,
    // 关闭 mock 时（pnpm dev:web），接口转发到本地 Spring Boot，无需处理跨域
    proxy: { '/api': 'http://localhost:8080' },
  },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            vendor('react', ['react', 'react-dom', 'scheduler']),
            vendor('tanstack', ['@tanstack']),
            vendor('radix', ['radix-ui', '@radix-ui']),
            vendor('form', ['react-hook-form', 'zod', '@hookform']),
            vendor('charts', ['recharts', 'd3-.*', 'victory-vendor']),
          ],
        },
      },
    },
  },
  test: {
    name: 'sample',
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    css: false,
  },
})
