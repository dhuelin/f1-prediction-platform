import { useEffect, useCallback } from 'react'
import { useThemeStore, type ThemeMode } from '@/store/themeStore'

/** Same values as the background token; the browser bar follows the app's theme. */
const BAR_COLOR = { dark: '#0D0F11', light: '#F2F3F5' } as const

/** Puts the theme on <html> and on the browser bar (theme-color). */
function applyTheme(mode: 'dark' | 'light') {
  const root = document.documentElement
  root.classList.remove('dark', 'light')
  root.classList.add(mode)
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((meta) => {
    meta.content = BAR_COLOR[mode]
  })
}

/**
 * Returns the current effective theme (resolved from 'system' if needed),
 * and helpers to toggle or set the theme.
 *
 * Side-effect: applies `class="dark"` or `class="light"` to `<html>`.
 */
export function useTheme() {
  const { theme, setTheme } = useThemeStore()

  const getSystemPreference = useCallback((): 'dark' | 'light' => {
    if (typeof window === 'undefined') return 'dark'
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  }, [])

  const resolvedTheme: 'dark' | 'light' =
    theme === 'system' ? getSystemPreference() : theme

  // Apply class to <html> whenever resolved theme changes
  useEffect(() => {
    applyTheme(resolvedTheme)
  }, [resolvedTheme])

  // Listen to system preference changes when in 'system' mode
  useEffect(() => {
    if (theme !== 'system') return

    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
    const handleChange = () => applyTheme(mediaQuery.matches ? 'dark' : 'light')

    mediaQuery.addEventListener('change', handleChange)
    return () => mediaQuery.removeEventListener('change', handleChange)
  }, [theme])

  const toggle = useCallback(() => {
    if (theme === 'dark') setTheme('light')
    else if (theme === 'light') setTheme('dark')
    else {
      // From 'system', toggle to the opposite of current system preference
      setTheme(getSystemPreference() === 'dark' ? 'light' : 'dark')
    }
  }, [theme, setTheme, getSystemPreference])

  return {
    theme,
    resolvedTheme,
    isDark: resolvedTheme === 'dark',
    toggle,
    setTheme: setTheme as (t: ThemeMode) => void,
  }
}
