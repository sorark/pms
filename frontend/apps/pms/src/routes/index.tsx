import { createFileRoute, redirect } from '@tanstack/react-router'
import { hasPermission } from '@sorark/raku/core'

/** 首页：能看社员一览时进入一览，否则进入「我的信息」（如只负责系统运维的用户） */
export const Route = createFileRoute('/')({
  beforeLoad: () => {
    throw redirect({ to: hasPermission('employee:view') ? '/employees' : '/me' })
  },
})
