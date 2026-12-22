import { Icon } from '@/components/ui/Icon'
import { useT } from '@/i18n'
import { useTheme } from '@/hooks/useTheme'
import { cn } from '@/lib/utils'

export interface ThemeToggleProps {
  className?: string
}

export function ThemeToggle({ className }: ThemeToggleProps) {
  const t = useT()
  const { isDark, toggle, resolvedTheme } = useTheme()

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={t(isDark ? 'nav.lightMode' : 'nav.darkMode')}
      className={cn(
        'inline-flex h-9 w-9 items-center justify-center rounded-md',
        'text-text-secondary hover:text-text-primary hover:bg-surface-raised',
        'transition-colors duration-150',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-fill',
        className,
      )}
    >
      <Icon name={resolvedTheme === 'dark' ? 'moon' : 'sun'} size={20} />
    </button>
  )
}

export default ThemeToggle
