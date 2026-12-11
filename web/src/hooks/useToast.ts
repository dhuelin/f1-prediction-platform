import { useCallback, useEffect, useRef, useState } from 'react'
import type { ToastState } from '@/components/ui/Toast'

/** Toast state with a 4-second auto-dismiss. */
export function useToast() {
  const [toast, setToast] = useState<ToastState | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const show = useCallback((message: string, variant: ToastState['variant']) => {
    setToast({ message, variant })
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setToast(null), 4000)
  }, [])
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])
  const dismiss = useCallback(() => setToast(null), [])
  return { toast, show, dismiss }
}
