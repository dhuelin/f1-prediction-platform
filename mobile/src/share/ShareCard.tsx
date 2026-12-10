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

const ShareCardView = React.forwardRef<View, { card: ShareCardData }>(({ card }, ref) => {
  const rows = card.rows.slice(0, MAX_ROWS + 1)
  return (
    <View ref={ref} collapsable={false} style={styles.card}>
      <View style={styles.topBar} />
      <Text style={styles.brand}>
        Pitwall <Text style={{ color: RED }}>Guru</Text>
      </Text>
      <Text style={styles.eyebrow} numberOfLines={1}>{card.eyebrow}</Text>
      <Text style={styles.title} numberOfLines={1}>{card.title}</Text>
      <View style={styles.rows}>
        {rows.map((row, i) => (
          <View key={`${row.rank}-${i}`} style={[styles.row, row.highlight && styles.rowHighlight]}>
            <Text style={[styles.rank, { color: row.rank <= 3 ? RED : MUTED }]}>{row.rank}</Text>
            <Text style={[styles.label, row.highlight && { fontWeight: '800' }]} numberOfLines={1}>
              {row.label}
            </Text>
            {row.value ? <Text style={styles.value}>{row.value}</Text> : null}
          </View>
        ))}
      </View>
      <Text style={styles.site}>pitwall.guru</Text>
      <Text style={styles.disclaimer} numberOfLines={1} adjustsFontSizeToFit>
        Pitwall Guru is unofficial and is not associated in any way with the Formula 1 companies.
      </Text>
    </View>
  )
})
ShareCardView.displayName = 'ShareCardView'

/**
 * Returns an off-screen host to render once per screen and a share function.
 * share() draws the card, captures it and opens the share sheet.
 */
export function useShareCard() {
  const ref = useRef<View>(null)
  const [card, setCard] = useState<ShareCardData | null>(null)
  const [sharing, setSharing] = useState(false)

  const share = useCallback(async (next: ShareCardData, dialogTitle: string) => {
    setSharing(true)
    setCard(next)
    try {
      // Let the card lay out before capturing it.
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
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
      setSharing(false)
    }
  }, [])

  const host = card ? (
    <View pointerEvents="none" style={styles.offscreen} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <ShareCardView ref={ref} card={card} />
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
  brand: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  eyebrow: { color: MUTED, fontSize: 10, fontWeight: '600', marginTop: 10 },
  title: { color: '#FFFFFF', fontSize: 18, fontWeight: '800', marginTop: 2 },
  rows: { flex: 1, marginTop: 10, gap: 3 },
  row: { flexDirection: 'row', alignItems: 'center', backgroundColor: SURFACE, borderRadius: 4, height: 17, paddingHorizontal: 8 },
  rowHighlight: { backgroundColor: 'rgba(232, 0, 45, 0.22)' },
  rank: { width: 20, fontSize: 11, fontWeight: '800', textAlign: 'right', marginRight: 10 },
  label: { flex: 1, color: '#FFFFFF', fontSize: 10, fontWeight: '600' },
  value: { color: '#FFFFFF', fontSize: 10, fontWeight: '700', marginLeft: 8 },
  site: { color: '#FFFFFF', fontSize: 10, fontWeight: '700', marginTop: 6 },
  disclaimer: { color: MUTED, fontSize: 7, marginTop: 2, marginBottom: 14 },
})
