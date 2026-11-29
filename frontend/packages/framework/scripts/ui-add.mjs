#!/usr/bin/env node
// 添加 shadcn 基础控件到框架：pnpm --filter @raku/framework ui:add dialog tabs ...
// shadcn 生成的文件使用 @/ 别名，这里统一改写为相对路径（框架内部禁止使用 @/）
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const names = process.argv.slice(2)
if (!names.length) {
  console.error('用法：pnpm --filter @raku/framework ui:add <组件名...>')
  process.exit(1)
}

const before = new Map(
  fs
    .readdirSync(path.join(root, 'src/ui'))
    .map((f) => [f, fs.statSync(path.join(root, 'src/ui', f)).mtimeMs]),
)
const r = spawnSync('npx', ['-y', 'shadcn@latest', 'add', '-y', ...names], {
  cwd: root,
  stdio: 'inherit',
})
if (r.status !== 0) process.exit(r.status ?? 1)

const SRC = path.join(root, 'src')
for (const f of fs.readdirSync(path.join(SRC, 'ui'))) {
  const file = path.join(SRC, 'ui', f)
  if (before.get(f) === fs.statSync(file).mtimeMs) continue
  const code = fs.readFileSync(file, 'utf8').replace(/(['"])@\/([^'"]+)\1/g, (_, q, p) => {
    let rel = path.relative(path.dirname(file), path.join(SRC, p))
    if (!rel.startsWith('.')) rel = './' + rel
    return q + rel + q
  })
  fs.writeFileSync(file, code)
  console.log('已改写为相对路径：', path.relative(root, file))
}
