import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Language } from '../../i18n/config'

export type Theme = 'light' | 'dark' | 'system'

interface AppState {
  theme: Theme
  /** 用户选择的语言；undefined 表示尚未选择，按浏览器语言 */
  language?: Language
  sidebarCollapsed: boolean
  setTheme: (theme: Theme) => void
  setLanguage: (language: Language) => void
  toggleSidebar: () => void
}

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      theme: 'system',
      language: undefined,
      sidebarCollapsed: false,
      setTheme: (theme) => set({ theme }),
      setLanguage: (language) => set({ language }),
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
    }),
    { name: 'raku-app' },
  ),
)
