import { useEffect, useSyncExternalStore } from 'react'
import { useAppStore } from '../stores/app'

const DARK_QUERY = '(prefers-color-scheme: dark)'

function subscribeSystemTheme(onChange: () => void) {
  const mql = window.matchMedia(DARK_QUERY)
  mql.addEventListener('change', onChange)
  return () => mql.removeEventListener('change', onChange)
}

/** 当前实际生效的主题（system 模式下跟随系统实时变化） */
export function useResolvedTheme(): 'light' | 'dark' {
  const theme = useAppStore((s) => s.theme)
  const systemDark = useSyncExternalStore(
    subscribeSystemTheme,
    () => window.matchMedia(DARK_QUERY).matches,
    () => false,
  )
  if (theme !== 'system') return theme
  return systemDark ? 'dark' : 'light'
}

/** 把主题同步到 <html class="dark"> */
export function useThemeEffect() {
  const resolved = useResolvedTheme()
  useEffect(() => {
    document.documentElement.classList.toggle('dark', resolved === 'dark')
  }, [resolved])
}
