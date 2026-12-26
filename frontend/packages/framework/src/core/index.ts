// 请求与数据
export {
  API_BASE,
  ApiError,
  apiErrorFrom,
  authHeaders,
  http,
  isOptimisticLockError,
  setUnauthorizedHandler,
  type RequestOptions,
} from './request'
export { DATE_TIME_FORMAT, formatDateTime } from './datetime'
export { copyText } from './clipboard'
export { filesApi, formatFileSize, uploadFile, type FileInfo } from './files'
export { queryClient } from './query-client'
export { createCrudHooks, type CrudApi } from './crud'
export { authApi } from './auth-api'

// 路由守卫（约定：业务系统需提供 /login、/403 路由）
export { requireAuth, requirePermission } from './guards'

// 全局状态
export { useAppStore, type Theme } from './stores/app'
export { getAuth, hasPermission, useAuthStore } from './stores/auth'

// hooks
export { useAccess } from './hooks/use-access'
export { useDebounce } from './hooks/use-debounce'
export { useDisclosure } from './hooks/use-disclosure'
export {
  useMediaQuery,
  useIsMobile,
  useCoarsePointer,
  MOBILE_QUERY,
  COARSE_POINTER_QUERY,
} from './hooks/use-media-query'
export { useMoneySettings, type MoneySettings } from './hooks/use-money-settings'
export {
  aiApi,
  useAiSettings,
  type AiSettings,
  type AiFieldKind,
  type AiFormField,
  type AiFormFillRequest,
  type AiFormFillResponse,
  type AiFormFillRowsResponse,
  type AiChatMessage,
  type AiChatScreen,
  type AiChatRequest,
  type AiChatResponse,
  type AiChatProposal,
  type AiChatChart,
  type AiChatSeries,
  type AiChatQuery,
  type AiChange,
  type AiActionResult,
} from './ai'
export { useResolvedTheme, useThemeEffect } from './hooks/use-theme'

// 类型
export type { ApiErrorBody, AuditFields, PageParams, PageResult } from './types/api'
export type { CurrentUser, LoginParams, LoginResult } from './types/auth'
export type { AssertEqual } from './types/contract'

export {
  amountSchema,
  amountScale,
  currencyDigits,
  currencyOptions,
  formatAmount,
  isAmount,
  normalizeAmount,
  optionalAmountSchema,
  refineAmountScale,
  type AmountSchemaOptions,
  type FormatAmountOptions,
} from './money'
export { cn } from '../lib/utils'
