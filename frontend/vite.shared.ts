/**
 * 前端各项目共用的 Vite 设置。
 * dedupe：React、路由、i18n、状态库等有全局状态的依赖强制只有一份，框架与业务系统共享同一实例。
 */
export const dedupe = [
  'react',
  'react-dom',
  '@tanstack/react-query',
  '@tanstack/react-router',
  'i18next',
  'react-i18next',
  'zustand',
  'sonner',
]
