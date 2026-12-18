import { createFileRoute, redirect } from '@tanstack/react-router'

/** 首页：ホーム（ダッシュボード）。表示する部分は権限で決まる */
export const Route = createFileRoute('/')({
  beforeLoad: () => {
    throw redirect({ to: '/dashboard' })
  },
})
