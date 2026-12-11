import { cn } from '@/lib/utils'

export interface ToastState {
  message: string
  variant: 'success' | 'error'
}

/**
 * One toast for the app (#182): bottom-centre on phones, bottom-right from sm
 * up. Always mounted: the live region exists before the message arrives, so
 * screen readers announce it; the visible box is hidden from them to avoid a
 * second reading. The default clears the phone tab bar; offsetClass moves it
 * above a sticky bar.
 */
export function Toast({ toast, onDismiss, offsetClass = 'bottom-20 md:bottom-4' }: {
  toast: ToastState | null
  onDismiss: () => void
  offsetClass?: string
}) {
  return (
    <>
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {toast?.message ?? ''}
      </div>
      {toast && (
        <div
          className={cn(
            'fixed inset-x-4 z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-lg border bg-surface px-4 py-3 text-sm font-medium shadow-overlay',
            'sm:inset-x-auto sm:right-4 sm:mx-0',
            offsetClass,
            toast.variant === 'success' ? 'border-green-500/30 text-success' : 'border-red-500/30 text-danger',
          )}
        >
          <span aria-hidden="true">{toast.message}</span>
          <button
            type="button"
            onClick={onDismiss}
            className="-m-2 p-2 opacity-70 hover:opacity-100"
            aria-label="Dismiss notice"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      )}
    </>
  )
}
