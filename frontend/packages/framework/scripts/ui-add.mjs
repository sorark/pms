#!/usr/bin/env node
// 添加 shadcn 基础控件到框架：pnpm --filter @sorark/raku ui:add dialog tabs ...
// shadcn 生成的文件使用 @/ 别名，这里统一改写为相对路径（框架内部禁止使用 @/）
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const names = process.argv.slice(2)
if (!names.length) {
  console.error('用法：pnpm --filter @sorark/raku ui:add <组件名...>')
  process.exit(1)
}

const before = new Map(
  fs
    .readdirSync(path.join(root, 'src/ui'))
    .map((f) => [f, fs.statSync(path.join(root, 'src/ui', f)).mtimeMs]),
)
// shadcn CLI 可能自动安装新依赖（曾误装无关的 npm 包 cn），这里拦下：依赖一律由人工写入 catalog
const pkgFile = path.join(root, 'package.json')
const pkgBefore = fs.readFileSync(pkgFile, 'utf8')
const deps = (json) => {
  const p = JSON.parse(json)
  return new Set(Object.keys({ ...p.dependencies, ...p.devDependencies, ...p.peerDependencies }))
}

const r = spawnSync('npx', ['-y', 'shadcn@latest', 'add', '-y', ...names], {
  cwd: root,
  stdio: 'inherit',
})

const pkgAfter = fs.readFileSync(pkgFile, 'utf8')
if (pkgAfter !== pkgBefore) {
  const old = deps(pkgBefore)
  const added = [...deps(pkgAfter)].filter((d) => !old.has(d))
  fs.writeFileSync(pkgFile, pkgBefore)
  spawnSync('pnpm', ['install'], {
    cwd: root,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  })
  if (added.length) {
    console.warn(
      `\n⚠ shadcn 试图添加依赖：${added.join(', ')}，已撤回。` +
        '\n  确认需要时，把版本写入 pnpm-workspace.yaml 的 catalog，再在 package.json 中写 "catalog:"。',
    )
  }
}
if (r.status !== 0) process.exit(r.status ?? 1)

const SRC = path.join(root, 'src')
for (const f of fs.readdirSync(path.join(SRC, 'ui'))) {
  const file = path.join(SRC, 'ui', f)
  if (before.get(f) === fs.statSync(file).mtimeMs) continue
  const code = fs
    .readFileSync(file, 'utf8')
    // 新版 registry 有时生成 from "cn"，指向框架的 lib/utils
    .replace(/from (['"])cn\1/g, (_, q) => `from ${q}@/lib/utils${q}`)
    .replace(/(['"])@\/([^'"]+)\1/g, (_, q, p) => {
      let rel = path.relative(path.dirname(file), path.join(SRC, p))
      if (!rel.startsWith('.')) rel = './' + rel
      return q + rel + q
    })
  fs.writeFileSync(file, code)
  console.log('已改写为相对路径：', path.relative(root, file))
}
