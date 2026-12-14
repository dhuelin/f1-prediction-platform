import { useT } from '@/i18n'
import type { ReactNode } from 'react'
import { Button } from './Button'
import { cn } from '@/lib/utils'

export interface ErrorStateProps {
  message?: string
  onRetry?: () => void
  className?: string
}

/** Shown when data could not be loaded. Never fall back to invented data. */
export function ErrorState({ message, onRetry, className }: ErrorStateProps) {
  const t = useT()
  return (
    <div className={cn('flex flex-col items-center gap-3 py-6 text-center', className)}>
      <p role="alert" className="text-sm text-text-secondary">{message ?? t('common.loadError')}</p>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          {t('common.retry')}
        </Button>
      )}
    </div>
  )
}

export interface EmptyStateProps {
  title: string
  description?: string
  action?: ReactNode
  className?: string
}

/** Shown when a list loaded successfully but has nothing in it. */
export function EmptyState({ title, description, action, className }: EmptyStateProps) {
  return (
    <div className={cn('flex flex-col items-center gap-2 py-6 text-center', className)}>
      <p className="text-sm font-medium text-text-primary">{title}</p>
      {description && <p className="text-sm text-text-secondary">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  )
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn('animate-pulse rounded-md bg-surface-raised', className)} />
}

/** Wrap skeletons so screen readers hear "Loading…" while sighted users see placeholders. */
export function SkeletonGroup({ label = 'Loading…', className, children }: { label?: string; className?: string; children: ReactNode }) {
  return (
    <div role="status" aria-busy="true" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  )
}
