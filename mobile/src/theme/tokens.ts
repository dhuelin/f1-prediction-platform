import { Platform } from 'react-native'

// ---- Colours ("night race pit wall", #282; same values as web/src/styles/tokens.css) ----
// Dark is the default; the *Light keys are the light-mode equivalents.
// Screens read text colours from useTheme().colors, which picks per theme.
export const colors = {
  background: '#0D0F11',      // the brand black
  surface: '#15181C',         // cards, bars
  surfaceElevated: '#1D2126', // rows on cards, inputs
  surface3: '#262B32',        // pressed, chips, secondary buttons
  border: '#2A2F36',
  borderStrong: '#6B7480',    // input and outlined-button borders (3.8:1 on surface)
  primary: '#E8002D',         // brand red: one primary action per screen, and Live
  primaryHover: '#C40026',
  accent: '#FFB224',          // close calls and "locks soon" (same as warning); Live is `primary`
  brandText: '#FF5C72',       // red as text: 6.0:1 on surface
  brandTint: '#2A1218',
  textPrimary: '#F4F5F7',
  textSecondary: '#AEB5BF',
  textMuted: '#8C95A1',       // 5.9:1 on surface (WCAG AA)
  success: '#3DDC84',
  successTint: '#12261C',
  warning: '#FFB224',
  warningTint: '#2A2110',
  error: '#FF6B6B',
  info: '#6BB1FF',
  infoTint: '#13202F',
  purple: '#B99AFF',          // fastest lap only
  gold: '#F5C542',
  silver: '#C9D0D9',
  bronze: '#E0915A',
  // Light mode equivalents
  backgroundLight: '#F2F3F5',
  surfaceLight: '#FFFFFF',
  surfaceElevatedLight: '#F7F8FA',
  surface3Light: '#ECEEF1',
  borderLight: '#E1E4E8',
  borderStrongLight: '#7C8590',
  brandTextLight: '#C00024',
  brandTintLight: '#FDECEF',
  textPrimaryLight: '#0D0F11',
  textSecondaryLight: '#4A525C',
  textMutedLight: '#626B77', // 5.4:1 on white (WCAG AA)
  successLight: '#137A3F',
  successTintLight: '#E6F6EC',
  warningLight: '#8F5200',
  warningTintLight: '#FFF3DC',
  errorLight: '#B91C1C',
  infoLight: '#1B5FD1',
  infoTintLight: '#E8F0FE',
  purpleLight: '#6B3FD4',
  goldLight: '#7A5A00',
  silverLight: '#5B6470',
  bronzeLight: '#9A4E1C',
}

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  '2xl': 48,
}

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  full: 9999,
}

export const typography = {
  fontFamily: Platform.OS === 'ios' ? 'System' : 'Roboto',
  // Barlow Condensed (SIL OFL), loaded in App.tsx: titles, positions, points,
  // countdown, driver codes. Each weight is its own family in React Native.
  display: 'BarlowCondensed_600SemiBold',
  displayBold: 'BarlowCondensed_700Bold',
  displayItalic: 'BarlowCondensed_700Bold_Italic',
  sizes: {
    xs: 11,
    sm: 13,
    base: 15,
    lg: 17,
    xl: 20,
    '2xl': 24,
    '3xl': 30,
  },
  weights: {
    normal: '400' as const,
    medium: '500' as const,
    semibold: '600' as const,
    bold: '700' as const,
    extrabold: '800' as const,
  },
}
