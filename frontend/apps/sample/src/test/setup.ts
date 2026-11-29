import '@raku/framework/testing'
import { afterAll, afterEach, beforeAll } from 'vitest'
import i18n from '@/i18n'
import { db } from '@/mocks/db'
import { server } from '@/mocks/server'

beforeAll(async () => {
  // 测试断言基于中文文案
  await i18n.changeLanguage('zh-CN')
  server.listen({ onUnhandledFrame: 'error' })
})
afterEach(() => {
  server.resetHandlers()
  db.reset()
})
afterAll(() => server.close())
