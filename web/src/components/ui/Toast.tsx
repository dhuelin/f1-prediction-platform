import { cn } from '@/lib/utils'

export interface ToastState {
  message: string
  variant: 'success' | 'error'
}

/** One toast style for the app (#182): bottom-centre on phones, bottom-right from sm up. */
export function Toast({ toast, onDismiss }: { toast: ToastState; onDismiss: () => void }) {
  return (
    <div
      role={toast.variant === 'error' ? 'alert' : 'status'}
      aria-live={toast.variant === 'error' ? 'assertive' : 'polite'}
      className={cn(
        'fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-lg border bg-surface px-4 py-3 text-sm font-medium shadow-lg',
        'sm:inset-x-auto sm:right-4 sm:mx-0',
        toast.variant === 'success' ? 'border-green-500/30 text-success' : 'border-red-500/30 text-danger',
      )}
    >
      <span>{toast.message}</span>
      <button
        type="button"
        onClick={onDismiss}
        className="-m-2 p-2 opacity-70 hover:opacity-100"
        aria-label="Dismiss"
      >
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </div>
  )
}
