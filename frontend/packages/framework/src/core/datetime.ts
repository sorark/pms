import { format } from 'date-fns'

/** 时刻的统一显示格式（浏览器时区） */
export const DATE_TIME_FORMAT = 'yyyy-MM-dd HH:mm:ss'

/**
 * 显示时刻（接口中的 UTC ISO 8601 → 浏览器时区的 yyyy-MM-dd HH:mm:ss）。空值显示为 fallback。
 * 所有画面统一用这个函数，不各自写格式
 */
export function formatDateTime(value?: string | Date | null, fallback = '-') {
  return value
    ? format(typeof value === 'string' ? new Date(value) : value, DATE_TIME_FORMAT)
    : fallback
}
