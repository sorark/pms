import { createFileRoute } from '@tanstack/react-router'
import { ForbiddenPage } from '@raku/framework/pages'

export const Route = createFileRoute('/403')({
  component: ForbiddenPage,
})
