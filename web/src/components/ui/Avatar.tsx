import React from 'react'
import { cn } from '@/lib/utils'

export type AvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl'

export interface AvatarProps {
  src?: string
  alt?: string
  name?: string
  size?: AvatarSize
  /** The signed-in user: a brand ring, the only colour an avatar carries. */
  me?: boolean
  className?: string
}

const sizeClasses: Record<AvatarSize, string> = {
  xs: 'h-6 w-6 text-xs',
  sm: 'h-8 w-8 text-sm',
  md: 'h-10 w-10 text-base',
  lg: 'h-12 w-12 text-lg',
  xl: 'h-16 w-16 text-xl',
}

/**
 * Generate initials from a display name.
 * e.g. "Max Verstappen" → "MV", "Lewis" → "L"
 */
function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/)
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase()
  return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase()
}

export function Avatar({ src, alt, name, size = 'md', me = false, className }: AvatarProps) {
  const [imgError, setImgError] = React.useState(false)

  const showImage = src && !imgError
  const initials = name ? getInitials(name) : '?'

  return (
    <span
      className={cn(
        'inline-flex items-center justify-center rounded-full flex-shrink-0 overflow-hidden',
        'bg-surface-3 font-display font-semibold text-text-primary',
        me && 'ring-2 ring-brand-fill',
        sizeClasses[size],
        className,
      )}
      aria-label={alt ?? name}
      role="img"
    >
      {showImage ? (
        <img
          src={src}
          alt={alt ?? name ?? ''}
          className="h-full w-full object-cover"
          onError={() => setImgError(true)}
        />
      ) : (
        <span aria-hidden="true">{initials}</span>
      )}
    </span>
  )
}

export default Avatar
