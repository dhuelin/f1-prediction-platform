import React from 'react'
import { cn } from '@/lib/utils'

export type AvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl'

export interface AvatarProps {
  src?: string
  alt?: string
  name?: string
  size?: AvatarSize
  /** The signed-in user: a brand ring. */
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

/** Helmet colours: white initials read on all of them (5:1 or better), and none is the brand red. */
const HELMETS = ['#3B5BA9', '#7A4FB5', '#1F7A6D', '#9A5B13', '#A23B72', '#4B6478']

/** The same player has the same colour everywhere, here and in the phone app. */
function helmet(name: string): string {
  let sum = 0
  for (const ch of name) sum = (sum * 31 + ch.charCodeAt(0)) % 9973
  return HELMETS[sum % HELMETS.length]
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
        'font-display font-semibold text-white',
        me && 'ring-2 ring-brand-fill',
        sizeClasses[size],
        className,
      )}
      style={{ backgroundColor: helmet(name ?? '') }}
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
