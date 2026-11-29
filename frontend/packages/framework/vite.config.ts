/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { dedupe } from '../../vite.shared.ts'

// 框架自身的测试与 Storybook 使用（框架不单独构建，由业务系统直接引用源码）
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { dedupe },
  test: {
    name: 'framework',
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    css: false,
  },
})
