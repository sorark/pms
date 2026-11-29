import { withThemeByClassName } from '@storybook/addon-themes'
import type { Preview } from '@storybook/react-vite'
import { useEffect } from 'react'
import { Toaster } from 'sonner'
import i18n from 'i18next'
import { LANGUAGES } from '../src/i18n/config'
import { initI18n } from '../src/i18n/setup'
import { TooltipProvider } from '../src/ui/tooltip'
import '../src/styles.css'

// Storybook 只展示框架控件，只加载框架文案
initI18n({ 'zh-CN': {}, ja: {}, en: {} }, { language: 'zh-CN' })

const preview: Preview = {
  parameters: {
    layout: 'padded',
    controls: { matchers: { color: /(background|color)$/i, date: /Date$/i } },
  },
  // 工具栏语言切换
  globalTypes: {
    locale: {
      description: 'Language',
      toolbar: {
        icon: 'globe',
        items: LANGUAGES.map((l) => ({ value: l.code, title: l.label })),
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { locale: 'zh-CN' },
  decorators: [
    withThemeByClassName({ themes: { light: '', dark: 'dark' }, defaultTheme: 'light' }),
    (Story, context) => {
      const locale = context.globals.locale as string
      useEffect(() => {
        void i18n.changeLanguage(locale)
      }, [locale])
      return (
        <TooltipProvider>
          <div className="bg-background p-1 text-foreground">
            <Story />
          </div>
          <Toaster richColors position="top-center" />
        </TooltipProvider>
      )
    },
  ],
}

export default preview
