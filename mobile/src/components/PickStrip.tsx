import React from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Icon } from '@/components/ui'
import { useTheme } from '@/hooks/useTheme'
import { useT } from '@/i18n'
import { radius, typography } from '@/theme/tokens'

interface Props {
  /** Drivers in order, first place first. */
  codes: string[]
  /** Cells to draw; the ones without a driver stay empty. */
  length?: number
  /** Where each driver finished: colours the cells and adds the place under the code. */
  positionOf?: Map<string, number>
  /** The place above the code. */
  numbered?: boolean
  /** On a tinted card, where the usual cell colour would disappear. */
  tinted?: boolean
  /** Leaves room for ten in a short row, so its columns match the strips around it. */
  aligned?: boolean
  /** A bar in this colour along the bottom of a cell. */
  colorOf?: (code: string) => string
}

const PER_ROW = 10

/**
 * A ranking as one row of small cells, like a timing screen: ten to a row, so the same
 * place sits in the same column in every strip on the screen. Decorative for screen
 * readers: whoever draws it says the picks in words.
 */
export default function PickStrip({ codes, length = codes.length, positionOf, numbered = false, tinted = false, aligned = false, colorOf }: Props) {
  const { colors: c } = useTheme()
  const t = useT()
  const cells = Array.from({ length: Math.max(length, codes.length) }, (_, i) => codes[i] ?? null)
  const rows: (string | null)[][] = []
  for (let i = 0; i < cells.length; i += PER_ROW) rows.push(cells.slice(i, i + PER_ROW))

  return (
    <View style={styles.rows} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {rows.map((row, r) => (
        <View key={r} style={styles.row}>
          {row.map((code, i) => {
            const place = r * PER_ROW + i + 1
            const actual = code ? positionOf?.get(code) : undefined
            const exact = actual === place
            const close = actual !== undefined && Math.abs(actual - place) === 1
            const color = exact ? c.success : close ? c.warning : code ? c.textPrimary : c.textMuted
            return (
              <View
                key={place}
                style={[styles.cell, {
                  backgroundColor: exact ? c.successTint : close ? c.warningTint : code ? (tinted ? c.surface : c.surface3) : 'transparent',
                  borderColor: exact ? c.success : code ? 'transparent' : c.border,
                }]}
              >
                {numbered && <Text maxFontSizeMultiplier={1.1} style={[styles.small, { color: c.textMuted }]}>{place}</Text>}
                {(code || !numbered) && (
                  <Text maxFontSizeMultiplier={1.1} numberOfLines={1} adjustsFontSizeToFit style={[styles.code, { color }]}>{code ?? place}</Text>
                )}
                {positionOf && code && (exact
                  ? <View style={styles.mark}><Icon name="check" color={c.success} size={13} /></View>
                  : <Text maxFontSizeMultiplier={1.1} style={[styles.small, { color: close ? c.warning : c.textMuted }]}>{actual ? t('picks.finished', { position: actual }) : t('common.none')}</Text>)}
                {colorOf && code && <View style={[styles.bar, { backgroundColor: colorOf(code) }]} />}
              </View>
            )
          })}
          {/* Keeps the columns in line when the last row is short. */}
          {Array.from({ length: aligned || rows.length > 1 ? PER_ROW - row.length : 0 }, (_, i) => <View key={`gap${i}`} style={styles.gap} />)}
        </View>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  rows: { gap: 4 },
  row: { flexDirection: 'row', gap: 3 },
  cell: { flex: 1, minHeight: 40, borderRadius: 6, borderWidth: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', paddingVertical: 3 },
  gap: { flex: 1 },
  code: { fontFamily: typography.display, fontSize: 15, lineHeight: 18 },
  small: { fontFamily: typography.display, fontSize: 12, lineHeight: 15 },
  mark: { height: 15, justifyContent: 'center' },
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 4, borderBottomLeftRadius: radius.sm, borderBottomRightRadius: radius.sm },
})
