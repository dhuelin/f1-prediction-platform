import { useColorScheme } from 'react-native'
import { useThemeStore } from '@/store/themeStore'
import { colors } from '@/theme/tokens'

export function useTheme() {
  const preference = useThemeStore(s => s.preference)
  // The phone's setting, live; a light or dark choice is also set as the
  // system override (themeStore), so this agrees with the native parts.
  const system = useColorScheme()
  const isDark = preference === 'system' ? system !== 'light' : preference === 'dark'

  const c = {
    background:      isDark ? colors.background      : colors.backgroundLight,
    surface:         isDark ? colors.surface          : colors.surfaceLight,
    surfaceElevated: isDark ? colors.surfaceElevated  : colors.surfaceElevatedLight,
    surface3:        isDark ? colors.surface3         : colors.surface3Light,
    border:          isDark ? colors.border           : colors.borderLight,
    borderStrong:    isDark ? colors.borderStrong     : colors.borderStrongLight,
    textPrimary:     isDark ? colors.textPrimary      : colors.textPrimaryLight,
    textSecondary:   isDark ? colors.textSecondary    : colors.textSecondaryLight,
    textMuted:       isDark ? colors.textMuted        : colors.textMutedLight,
    primary:         colors.primary,
    accent:          colors.accent,
    // Text-safe on both backgrounds (#182); `colors.*` stay for fills and borders.
    brandText:       isDark ? colors.brandText        : colors.brandTextLight,
    brandTint:       isDark ? colors.brandTint        : colors.brandTintLight,
    success:         isDark ? colors.success          : colors.successLight,
    successTint:     isDark ? colors.successTint      : colors.successTintLight,
    warning:         isDark ? colors.warning          : colors.warningLight,
    warningTint:     isDark ? colors.warningTint      : colors.warningTintLight,
    error:           isDark ? colors.error            : colors.errorLight,
    info:            isDark ? colors.info             : colors.infoLight,
    infoTint:        isDark ? colors.infoTint         : colors.infoTintLight,
    purple:          isDark ? colors.purple           : colors.purpleLight,
    gold:            isDark ? colors.gold             : colors.goldLight,
    silver:          isDark ? colors.silver           : colors.silverLight,
    bronze:          isDark ? colors.bronze           : colors.bronzeLight,
  }

  return { isDark, colors: c }
}
