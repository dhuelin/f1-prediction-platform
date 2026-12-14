import React from 'react'
import { Image, StyleProp, View, ViewStyle } from 'react-native'
import Svg, { Path } from 'react-native-svg'
import { useTheme } from '@/hooks/useTheme'
import { colors } from '@/theme/tokens'

/**
 * Brand graphics from the owner's asset pack (docs/brand/). Nothing here is
 * drawn in code: the stripe paths are those of docs/brand/stripes.svg.
 */

/** The "guru with headset" emblem on a transparent background. Decorative. */
export function Emblem({ size = 96 }: { size?: number }) {
  return (
    <Image
      source={require('../../../assets/emblem.png')}
      style={{ width: size, height: size }}
      accessibilityIgnoresInvertColors
      accessibilityElementsHidden
      importantForAccessibility="no"
    />
  )
}

const RATIO = 2018 / 383

/** The "pitwall.guru" wordmark; it follows the theme. Read out as the brand name. */
export function Wordmark({ height = 36 }: { height?: number }) {
  const { isDark } = useTheme()
  return (
    <Image
      source={isDark
        ? require('../../../assets/wordmark-on-dark.png')
        : require('../../../assets/wordmark-on-light.png')}
      style={{ height, width: Math.round(height * RATIO) }}
      resizeMode="contain"
      accessible
      accessibilityRole="header"
      accessibilityLabel="Pitwall Guru"
      accessibilityIgnoresInvertColors
    />
  )
}

/** The three-stripe motif. Position it with `style` inside a clipping parent. */
export function Stripes({ size = 220, style }: { size?: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View pointerEvents="none" style={style} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={size} height={size} viewBox="0 0 1200 1200">
        <Path fill={colors.primary} d="M 740 0 H 935.3239 L 403.1662 760 H 207.8423 Z" />
        <Path fill={colors.primary} d="M 1069.6091 0 H 1264.9331 L 732.7753 760 H 537.4514 Z" />
        <Path fill={colors.primary} d="M 1399.2183 0 H 1594.5422 L 1062.3845 760 H 867.0605 Z" />
      </Svg>
    </View>
  )
}
