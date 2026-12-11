import React from 'react'
import { Link, type LinkProps } from 'react-router-dom'
import { cn } from '@/lib/utils'

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'danger-solid'
export type ButtonSize = 'sm' | 'md' | 'lg'

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  loading?: boolean
  children: React.ReactNode
}

const disabledClasses = 'disabled:opacity-40 disabled:cursor-not-allowed'

/**
 * One red fill per screen: `primary` is the screen's main action. `danger` is
 * an outline, so a destructive action never looks like the main one;
 * `danger-solid` is for the confirming button inside a confirmation dialog.
 */
const variantClasses: Record<ButtonVariant, string> = {
  primary: [
    'bg-brand-fill text-white border border-transparent',
    'hover:bg-brand-fill-hover active:bg-brand-fill-pressed active:scale-[0.98]',
    disabledClasses,
  ].join(' '),
  secondary: [
    'bg-surface-3 text-text-primary border border-transparent',
    'hover:bg-border active:bg-surface-raised',
    disabledClasses,
  ].join(' '),
  outline: [
    'bg-transparent text-text-primary border border-border-strong',
    'hover:bg-surface-raised active:bg-surface-3',
    disabledClasses,
  ].join(' '),
  ghost: [
    'bg-transparent text-text-secondary border border-transparent',
    'hover:bg-surface-raised hover:text-text-primary active:bg-surface-3',
    disabledClasses,
  ].join(' '),
  danger: [
    'bg-transparent text-brand border border-brand',
    'hover:bg-brand-tint active:bg-brand-tint',
    disabledClasses,
  ].join(' '),
  'danger-solid': [
    'bg-brand-fill text-white border border-transparent',
    'hover:bg-brand-fill-hover active:bg-brand-fill-pressed',
    disabledClasses,
  ].join(' '),
}

const sizeClasses: Record<ButtonSize, string> = {
  sm: 'min-h-8 px-3 text-sm rounded-md gap-1.5',
  md: 'min-h-10 px-4 text-[15px] rounded-lg gap-2',
  lg: 'min-h-12 px-5 text-[15px] rounded-lg gap-2',
}

function Spinner({ className }: { className?: string }) {
  return (
    <svg
      className={cn('animate-spin', className)}
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <circle
        className="opacity-25"
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="4"
      />
      <path
        className="opacity-75"
        fill="currentColor"
        d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
      />
    </svg>
  )
}

const baseClasses = [
  'inline-flex items-center justify-center font-semibold transition duration-150',
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-fill focus-visible:ring-offset-2 focus-visible:ring-offset-bg',
].join(' ')

/**
 * A link that looks like a button: navigation stays a link for screen readers
 * and keyboard users, instead of a button nested in a link (#182).
 */
export function LinkButton({
  variant = 'primary',
  size = 'md',
  className,
  children,
  ...props
}: LinkProps & { variant?: ButtonVariant; size?: ButtonSize }) {
  return (
    <Link className={cn(baseClasses, variantClasses[variant], sizeClasses[size], className)} {...props}>
      {children}
    </Link>
  )
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled,
  children,
  className,
  ...props
}: ButtonProps) {
  const iconSize = size === 'sm' ? 'h-3.5 w-3.5' : size === 'lg' ? 'h-5 w-5' : 'h-4 w-4'

  return (
    <button
      className={cn(
        baseClasses,
        variantClasses[variant],
        sizeClasses[size],
        loading && 'cursor-wait',
        className,
      )}
      disabled={disabled || loading}
      aria-busy={loading}
      {...props}
    >
      {loading && <Spinner className={iconSize} />}
      {children}
    </button>
  )
}

export default Button
