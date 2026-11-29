import { defineConfig } from 'vitest/config'

// 一次运行框架与所有业务系统的单元测试；各项目的设置见各自的 vite.config.ts
export default defineConfig({
  test: { projects: ['packages/*', 'apps/*'] },
})
