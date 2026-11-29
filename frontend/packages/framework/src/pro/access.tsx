import type { ReactNode } from 'react'
import { useAccess } from '../core/hooks/use-access'

interface AccessProps {
  permission?: string | string[]
  fallback?: ReactNode
  children: ReactNode
}

/** 权限控制：无权限时不渲染（或渲染 fallback） */
export function Access({ permission, fallback = null, children }: AccessProps) {
  const can = useAccess()
  return <>{can(permission) ? children : fallback}</>
}
