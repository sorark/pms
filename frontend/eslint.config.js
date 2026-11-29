import js from '@eslint/js'
import prettier from 'eslint-config-prettier'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import storybook from 'eslint-plugin-storybook'
import globals from 'globals'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  {
    ignores: [
      '**/dist',
      '**/storybook-static',
      '**/playwright-report',
      '**/test-results',
      '**/public/mockServiceWorker.js',
      '**/routeTree.gen.ts',
      '**/src/api/schema.d.ts',
      '!**/.storybook',
    ],
  },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['**/*.{ts,tsx}'],
    languageOptions: { ecmaVersion: 2022, globals: globals.browser },
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  {
    // shadcn 基础控件、路由文件、框架页面会同时导出组件与常量/配置
    files: ['**/src/ui/**', '**/src/routes/**', 'packages/framework/src/pages/**'],
    rules: { 'react-refresh/only-export-components': 'off' },
  },

  // ---------- 边界规则：框架与业务系统之间 ----------
  {
    // 框架不能依赖任何业务系统；框架内部一律用相对路径（@/ 在业务系统中指向业务代码）
    files: ['packages/framework/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['@/*'], message: '框架内部请使用相对路径（@/ 是业务系统的别名）' },
            { group: ['**/apps/*', 'raku-*'], message: '框架不能依赖业务系统' },
          ],
        },
      ],
    },
  },
  {
    // 业务系统只能通过公开入口使用框架，不能引用框架内部文件或其他业务系统
    files: ['apps/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/packages/framework/**', '@raku/framework/src/**'],
              message: '请通过 @raku/framework/* 的公开入口使用框架',
            },
            { group: ['../../*/src/**', '**/apps/*/src/**'], message: '业务系统之间不能互相引用' },
          ],
        },
      ],
    },
  },

  ...storybook.configs['flat/recommended'],
  {
    files: ['**/*.stories.tsx'],
    rules: { 'react-hooks/rules-of-hooks': 'off' },
  },
  prettier,
)
