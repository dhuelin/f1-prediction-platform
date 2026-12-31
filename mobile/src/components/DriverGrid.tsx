import React, { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import type { Driver } from '@/api/types'
import { useTheme } from '@/hooks/useTheme'
import { useT } from '@/i18n'
import { teamColor } from '@/lib/teamColor'
import { radius, spacing, typography } from '@/theme/tokens'

interface Props {
  /** In championship order. */
  drivers: Driver[]
  /** How many of them, from the start, have raced this season; the rest wait behind a button. 0: unknown, show all. */
  racing: number
  picks: string[]
  full: boolean
  onAdd: (code: string) => void
  onRemove: (index: number) => void
}

/** "Andrea Kimi Antonelli" is Antonelli, "Nyck de Vries" is de Vries, "Carlos Sainz Jr." is Sainz Jr. */
const surname = (name: string) => name.match(/(?:\s\p{Ll}+)*\s\S+(?:\sJr\.?)?$/u)?.[0].trim() ?? name

/** The drivers to pick from, three to a row: team colour, code, surname and, once picked, the place. */
export default function DriverGrid({ drivers, racing, picks, full, onAdd, onRemove }: Props) {
  const { colors: c } = useTheme()
  const t = useT()
  const [showAll, setShowAll] = useState(false)
  const shown = showAll || racing === 0 ? drivers : drivers.filter((d, i) => i < racing || picks.includes(d.code))
  const hidden = drivers.length - shown.length

  return (
    <View>
      <View style={styles.grid}>
        {shown.map(d => {
          const pos = picks.indexOf(d.code)
          const picked = pos >= 0
          const disabled = !picked && full
          return (
            <Pressable
              key={d.code}
              onPress={() => (picked ? onRemove(pos) : onAdd(d.code))}
              disabled={disabled}
              accessibilityRole="button"
              accessibilityState={{ selected: picked, disabled }}
              accessibilityLabel={picked
                ? t('predict.pickedLabel', { name: d.name, position: pos + 1 })
                : full ? d.name : t('predict.pickLabel', { name: d.name, position: picks.length + 1 })}
              android_ripple={{ color: c.surface3 }}
              style={({ pressed }) => [
                styles.tile,
                { backgroundColor: picked || pressed ? c.surface3 : c.surface, borderColor: picked ? c.textPrimary : c.border, opacity: disabled ? 0.45 : 1 },
              ]}
            >
              <View style={[styles.bar, { backgroundColor: teamColor(d.team) }]} />
              <View style={styles.who}>
                <Text maxFontSizeMultiplier={1.2} style={[styles.code, { color: c.textPrimary }]}>{d.code}</Text>
                <Text maxFontSizeMultiplier={1.2} numberOfLines={1} style={[styles.name, { color: c.textSecondary }]}>
                  {surname(d.name)}
                </Text>
              </View>
              {picked && <Text maxFontSizeMultiplier={1.2} style={[styles.pos, { color: c.textPrimary }]}>{pos + 1}</Text>}
            </Pressable>
          )
        })}
      </View>
      {hidden > 0 && (
        <Pressable onPress={() => setShowAll(true)} accessibilityRole="button" accessibilityState={{ expanded: false }} style={styles.more}>
          <Text style={[styles.moreText, { color: c.textSecondary }]}>{t('predict.moreDrivers', { count: hidden })}</Text>
        </Pressable>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  tile: {
    flexBasis: '30%', flexGrow: 1, maxWidth: '32%', minHeight: 54, flexDirection: 'row', alignItems: 'center',
    borderRadius: radius.md, borderWidth: 1, overflow: 'hidden', paddingLeft: 14, paddingRight: 8,
  },
  bar: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 4 },
  who: { flex: 1 },
  code: { fontFamily: typography.displayBold, fontSize: 19, lineHeight: 22, letterSpacing: 0.6 },
  name: { fontSize: 13, lineHeight: 16 },
  pos: { fontFamily: typography.displayBold, fontSize: 26, fontVariant: ['tabular-nums'] },
  more: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  moreText: { fontSize: 13, fontWeight: '600', textDecorationLine: 'underline' },
})
