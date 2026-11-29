/**
 * 测试辅助（Vitest + jsdom）。业务系统的测试 setup 中引入：
 * import '@raku/framework/testing'
 */
import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

afterEach(() => {
  cleanup()
  localStorage.clear()
})

// jsdom 缺失的浏览器 API（Radix 组件依赖）
window.matchMedia ??= ((query: string) => ({
  matches: false,
  media: query,
  onchange: null,
  addEventListener: () => {},
  removeEventListener: () => {},
  addListener: () => {},
  removeListener: () => {},
  dispatchEvent: () => false,
})) as typeof window.matchMedia
window.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
}
Element.prototype.scrollIntoView ??= () => {}
Element.prototype.hasPointerCapture ??= () => false
Element.prototype.releasePointerCapture ??= () => {}

/** 拍平为 'a.b.c' 路径 → 文案 */
function flatten(obj: object, prefix = ''): Map<string, string> {
  const out = new Map<string, string>()
  for (const [k, v] of Object.entries(obj)) {
    if (v && typeof v === 'object')
      flatten(v, `${prefix}${k}.`).forEach((val, key) => out.set(key, val))
    else out.set(`${prefix}${k}`, String(v))
  }
  return out
}

const varsOf = (s: string) =>
  [...s.matchAll(/\{\{(\w+)\}\}/g)]
    .map((m) => m[1])
    .sort()
    .join(',')

/**
 * 比较两份词条：缺失 / 多余的 key、插值变量（{{name}}）不一致。返回问题列表，空数组表示一致。
 * @example expect(diffMessages(zhCN, ja)).toEqual([])
 */
export function diffMessages(base: object, other: object): string[] {
  const a = flatten(base)
  const b = flatten(other)
  const problems: string[] = []
  for (const key of a.keys()) if (!b.has(key)) problems.push(`missing: ${key}`)
  for (const key of b.keys()) if (!a.has(key)) problems.push(`extra: ${key}`)
  for (const [key, text] of a) {
    if (b.has(key) && varsOf(text) !== varsOf(b.get(key)!))
      problems.push(`variables differ: ${key}`)
  }
  return problems
}
