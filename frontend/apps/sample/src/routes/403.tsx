import { createFileRoute } from '@tanstack/react-router'
import { ForbiddenPage } from '@sorark/raku/pages'

export const Route = createFileRoute('/403')({
  component: ForbiddenPage,
})
