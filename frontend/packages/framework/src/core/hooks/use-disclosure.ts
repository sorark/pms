import { useCallback, useState } from 'react'

/** 控制弹窗/抽屉开关 */
export function useDisclosure(initial = false) {
  const [open, setOpen] = useState(initial)
  const onOpen = useCallback(() => setOpen(true), [])
  const onClose = useCallback(() => setOpen(false), [])
  const onToggle = useCallback(() => setOpen((v) => !v), [])
  return { open, setOpen, onOpen, onClose, onToggle }
}
