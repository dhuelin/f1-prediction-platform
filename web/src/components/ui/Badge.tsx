import React from 'react'
import { cn } from '@/lib/utils'

export type BadgeVariant =
  | 'default'
  | 'upcoming'
  | 'live'
  | 'finished'
  | 'locked'
  | 'primary'
  | 'success'
  | 'warning'
  | 'danger'

export type BadgeSize = 'sm' | 'md'

export interface BadgeProps {
  variant?: BadgeVariant
  size?: BadgeSize
  children: React.ReactNode
  className?: string
  dot?: boolean
}

/** Tint fill with coloured text. `live` is the one solid red badge. */
const variantClasses: Record<BadgeVariant, string> = {
  default: 'bg-surface-3 text-text-secondary',
  upcoming: 'bg-info-tint text-info',
  live: 'bg-brand-fill text-white',
  finished: 'bg-surface-3 text-text-secondary',
  locked: 'bg-warning-tint text-warning',
  primary: 'bg-brand-tint text-brand',
  success: 'bg-success-tint text-success',
  warning: 'bg-warning-tint text-warning',
  danger: 'bg-brand-tint text-danger',
}

const dotColours: Record<BadgeVariant, string> = {
  default: 'bg-text-muted',
  upcoming: 'bg-info',
  live: 'bg-white motion-safe:animate-pulse',
  finished: 'bg-text-muted',
  locked: 'bg-warning',
  primary: 'bg-brand-fill',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
}

const sizeClasses: Record<BadgeSize, string> = {
  sm: 'px-2 py-0.5 text-xs gap-1',
  md: 'px-2.5 py-0.5 text-xs gap-1.5',
}

export function Badge({
  variant = 'default',
  size = 'md',
  children,
  className,
  dot = false,
}: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center whitespace-nowrap rounded-full font-semibold',
        variantClasses[variant],
        sizeClasses[size],
        className,
      )}
    >
      {dot && (
        <span
          className={cn('h-1.5 w-1.5 rounded-full flex-shrink-0', dotColours[variant])}
          aria-hidden="true"
        />
      )}
      {children}
    </span>
  )
}

export default Badge
