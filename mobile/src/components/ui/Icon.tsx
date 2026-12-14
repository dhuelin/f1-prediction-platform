import React from 'react'
import Svg, { Circle, Path } from 'react-native-svg'

/**
 * The app's one icon set: 24 px grid, 1.75 px stroke, round joins. Paths are
 * from Lucide (ISC licence, see THIRD_PARTY_LICENSES.md). No emoji, no text glyphs.
 */
const PATHS = {
  home: ['M3 10.5 12 3l9 7.5', 'M5 9.5V20h14V9.5', 'M10 20v-6h4v6'],
  flag: ['M4 22V4', 'M4 4h13l-2 4 2 4H4'],
  trophy: ['M8 21h8', 'M12 17v4', 'M7 4h10v5a5 5 0 0 1-10 0V4z', 'M7 6H4v1a3 3 0 0 0 3 3', 'M17 6h3v1a3 3 0 0 1-3 3'],
  user: ['M4 21a8 8 0 0 1 16 0'],
  check: ['m5 12 5 5 9-10'],
  chevronRight: ['m9 6 6 6-6 6'],
  chevronLeft: ['m15 18-6-6 6-6'],
  share: ['M12 15V3', 'm7 8 5-5 5 5', 'M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6'],
  lock: ['M7 11h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2z', 'M8 11V7a4 4 0 0 1 8 0v4'],
  plus: ['M12 5v14', 'M5 12h14'],
  minus: ['M5 12h14'],
  x: ['M6 6l12 12', 'M18 6 6 18'],
  arrowUp: ['M12 19V5', 'm6 11 6-6 6 6'],
  arrowDown: ['M12 5v14', 'm6 13 6 6 6-6'],
  grip: [],
} as const

/** Icons drawn with dots (Lucide grip-vertical). */
const DOTS: Partial<Record<keyof typeof PATHS, [number, number][]>> = {
  grip: [[9, 5], [9, 12], [9, 19], [15, 5], [15, 12], [15, 19]],
}

export type IconName = keyof typeof PATHS

export default function Icon({ name, color, size = 24 }: { name: IconName; color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" accessibilityElementsHidden importantForAccessibility="no">
      {name === 'user' && <Circle cx={12} cy={8} r={4} stroke={color} strokeWidth={1.75} />}
      {DOTS[name]?.map(([cx, cy]) => <Circle key={`${cx},${cy}`} cx={cx} cy={cy} r={1.25} fill={color} />)}
      {PATHS[name].map(d => (
        <Path key={d} d={d} stroke={color} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" />
      ))}
    </Svg>
  )
}
