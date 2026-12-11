/**
 * Square share images (#209): league standings and a prediction. The card is
 * rendered off screen, captured with react-native-view-shot and handed to the
 * share sheet with expo-sharing. Same layout as the web image: brand,
 * pitwall.guru and the "unofficial" line, no third-party marks.
 */
import React, { useCallback, useRef, useState } from 'react'
import { Alert, StyleSheet, Text, View } from 'react-native'
import { captureRef } from 'react-native-view-shot'
import * as Sharing from 'expo-sharing'

export interface ShareRow {
  rank: number
  label: string
  /** Right-aligned value, e.g. "128 pts". */
  value?: string
  highlight?: boolean
}

export interface ShareCardData {
  /** Small line above the title, e.g. the league name. */
  eyebrow: string
  title: string
  rows: ShareRow[]
}

export const MAX_ROWS = 10
const SIZE = 360 // dp; captured at 1080 x 1080 px
const RED = '#E8002D'
const BG = '#0A0A0A'
const SURFACE = '#1A1A1A'
const MUTED = '#9CA3AF'

/** Race names on images and share texts leave out "Grand Prix" (a protected term): "Bahrain". */
export function raceLabel(name: string): string {
  return name.replace(/\s*grand prix\s*/i, ' ').replace(/\s+/g, ' ').trim() || name
}

// The card is a fixed-size image: system font scaling must not change its layout.
const T = (props: React.ComponentProps<typeof Text>) => <Text allowFontScaling={false} {...props} />

const ShareCardView = React.forwardRef<React.ComponentRef<typeof View>, { card: ShareCardData; onLayout: () => void }>(({ card, onLayout }, ref) => {
  const rows = card.rows.slice(0, MAX_ROWS + 1)
  return (
    <View ref={ref} collapsable={false} style={styles.card} onLayout={onLayout}>
      <View style={styles.topBar} />
      <T style={styles.brand}>
        Pitwall <T style={{ color: RED }}>Guru</T>
      </T>
      <T style={styles.eyebrow} numberOfLines={1}>{card.eyebrow}</T>
      <T style={styles.title} numberOfLines={1}>{card.title}</T>
      <View style={styles.rows}>
        {rows.map((row, i) => (
          <View key={`${row.rank}-${i}`} style={[styles.row, row.highlight && styles.rowHighlight]}>
            <T style={[styles.rank, { color: row.rank <= 3 ? RED : MUTED }]}>{row.rank}</T>
            <T style={[styles.label, row.highlight && { fontWeight: '800' }]} numberOfLines={1}>
              {row.label}
            </T>
            {row.value ? <T style={styles.value}>{row.value}</T> : null}
          </View>
        ))}
      </View>
      <T style={styles.site}>pitwall.guru</T>
      <T style={styles.disclaimer} numberOfLines={2}>
        Pitwall Guru is unofficial and is not associated in any way with the Formula 1 companies.
      </T>
    </View>
  )
})
ShareCardView.displayName = 'ShareCardView'

/**
 * Returns an off-screen host to render once per screen and a share function.
 * share() builds the card (which may load data), draws it, waits for its
 * layout, captures it and opens the share sheet. `sharing` is true throughout.
 */
export function useShareCard() {
  const ref = useRef<React.ComponentRef<typeof View>>(null)
  const [card, setCard] = useState<ShareCardData | null>(null)
  const [sharing, setSharing] = useState(false)
  const laidOut = useRef<(() => void) | null>(null)
  const sharingRef = useRef(false)

  const share = useCallback(async (build: () => ShareCardData | Promise<ShareCardData>, dialogTitle: string) => {
    if (sharingRef.current) return
    sharingRef.current = true
    setSharing(true)
    try {
      const next = await build()
      const layout = new Promise<void>(resolve => { laidOut.current = resolve })
      setCard({ ...next })
      // Wait for the card's layout, but never hang if it was already laid out identically.
      await Promise.race([layout, new Promise(resolve => setTimeout(resolve, 500))])
      await new Promise(resolve => requestAnimationFrame(resolve))
      if (!ref.current) throw new Error('Share card not mounted')
      const uri = await captureRef(ref, { format: 'png', width: 1080, height: 1080, result: 'tmpfile' })
      if (!(await Sharing.isAvailableAsync())) {
        Alert.alert('Share', 'Sharing isn’t available on this device.')
        return
      }
      await Sharing.shareAsync(uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle })
    } catch {
      Alert.alert('Share', 'Couldn’t create the image. Please try again.')
    } finally {
      laidOut.current = null
      sharingRef.current = false
      setSharing(false)
    }
  }, [])

  const host = card ? (
    <View pointerEvents="none" style={styles.offscreen} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <ShareCardView ref={ref} card={card} onLayout={() => laidOut.current?.()} />
    </View>
  ) : null

  return { host, share, sharing }
}

/** Standings rows: the top ten, plus the current user's row when they rank lower. */
export function standingsRows(
  standings: { userId: string; rank: number; totalPoints: number }[],
  nameFor: (userId: string) => string,
  currentUserId: string | undefined,
): ShareRow[] {
  const toRow = (s: (typeof standings)[number]): ShareRow => ({
    rank: s.rank,
    label: nameFor(s.userId),
    value: `${s.totalPoints} pts`,
    highlight: s.userId === currentUserId,
  })
  const top = standings.slice(0, MAX_ROWS).map(toRow)
  const me = standings.slice(MAX_ROWS).find(s => s.userId === currentUserId)
  return me ? [...top, toRow(me)] : top
}

const styles = StyleSheet.create({
  offscreen: { position: 'absolute', left: -10000, top: 0 },
  card: { width: SIZE, height: SIZE, backgroundColor: BG, paddingHorizontal: 24, paddingTop: 22 },
  topBar: { position: 'absolute', top: 0, left: 0, right: 0, height: 4, backgroundColor: RED },
  brand: { color: '#FFFFFF', fontSize: 14, lineHeight: 17, fontWeight: '800', includeFontPadding: false },
  eyebrow: { color: MUTED, fontSize: 10, lineHeight: 13, fontWeight: '600', marginTop: 10, includeFontPadding: false },
  title: { color: '#FFFFFF', fontSize: 18, lineHeight: 22, fontWeight: '800', marginTop: 2, includeFontPadding: false },
  rows: { flex: 1, marginTop: 10, gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', backgroundColor: SURFACE, borderRadius: 4, height: 16, paddingHorizontal: 8 },
  rowHighlight: { backgroundColor: 'rgba(232, 0, 45, 0.22)' },
  rank: { width: 20, fontSize: 11, lineHeight: 14, fontWeight: '800', textAlign: 'right', marginRight: 10, includeFontPadding: false },
  label: { flex: 1, color: '#FFFFFF', fontSize: 10, lineHeight: 14, fontWeight: '600', includeFontPadding: false },
  value: { color: '#FFFFFF', fontSize: 10, lineHeight: 14, fontWeight: '700', marginLeft: 8, includeFontPadding: false },
  site: { color: '#FFFFFF', fontSize: 10, lineHeight: 13, fontWeight: '700', marginTop: 6, includeFontPadding: false },
  disclaimer: { color: MUTED, fontSize: 7, lineHeight: 9, height: 18, marginTop: 2, marginBottom: 14, includeFontPadding: false },
})
