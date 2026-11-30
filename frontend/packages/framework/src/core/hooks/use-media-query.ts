import { useCallback, useSyncExternalStore } from 'react'

/** 订阅 CSS 媒体查询，结果随窗口变化实时更新 */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const mql = window.matchMedia(query)
      mql.addEventListener('change', onChange)
      return () => mql.removeEventListener('change', onChange)
    },
    [query],
  )
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  )
}

/** 手机尺寸（宽度小于 Tailwind 的 md 断点 768px）：表格改为卡片、弹窗全屏等 */
export const MOBILE_QUERY = '(max-width: 767px)'
export const useIsMobile = () => useMediaQuery(MOBILE_QUERY)

/** 触摸屏（手机、平板）：下拉框、日期改用系统原生控件 */
export const COARSE_POINTER_QUERY = '(pointer: coarse)'
export const useCoarsePointer = () => useMediaQuery(COARSE_POINTER_QUERY)
