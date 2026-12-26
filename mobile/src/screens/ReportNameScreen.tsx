import React, { useCallback, useState } from 'react'
import { FlatList, Pressable, StyleSheet, Text } from 'react-native'
import { useRoute, type RouteProp } from '@react-navigation/native'
import ScreenWrapper from '@/components/layout/ScreenWrapper'
import { Button, Card, Loader } from '@/components/ui'
import { useReload } from '@/hooks/useReload'
import { useTheme } from '@/hooks/useTheme'
import { getMembers } from '@/api/leagues'
import type { NameKind } from '@/api/names'
import { confirmReportName } from '@/lib/reportName'
import { useAuthStore } from '@/store/authStore'
import { radius, spacing } from '@/theme/tokens'
import type { LeagueStackParamList } from '@/navigation/AppNavigator'
import { useT } from '@/i18n'

interface Row { kind: NameKind; id: string; name: string }

/** The names in a league, to report an offensive one to support (#387). */
export default function ReportNameScreen() {
  const { colors: c, isDark } = useTheme()
  const t = useT()
  const { params: { leagueId, leagueName, global } } = useRoute<RouteProp<LeagueStackParamList, 'ReportName'>>()
  const userId = useAuthStore(s => s.user?.id)
  const [rows, setRows] = useState<Row[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [reported, setReported] = useState<Set<string>>(new Set())

  const load = useCallback(async () => {
    try {
      const players = (await getMembers(leagueId))
        .filter(m => m.userId !== userId)
        .map((m): Row => ({ kind: 'PLAYER', id: m.userId, name: m.username }))
        .sort((a, b) => a.name.localeCompare(b.name))
      setRows(global ? players : [{ kind: 'LEAGUE', id: leagueId, name: leagueName }, ...players])
      setFailed(false)
    } catch { setFailed(true) }
  }, [leagueId, leagueName, global, userId])
  useReload(load)

  if (!rows && !failed) return <ScreenWrapper header><Loader /></ScreenWrapper>

  return (
    <ScreenWrapper padded={false} header list>
      <FlatList
        data={rows ?? []}
        contentInsetAdjustmentBehavior="automatic"
        keyExtractor={r => r.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={rows?.length ? <Text style={[styles.hint, { color: c.textSecondary }]}>{t('reportName.hint')}</Text> : undefined}
        renderItem={({ item, index }) => {
          const done = reported.has(item.id)
          return (
            <Pressable
              onPress={() => confirmReportName(t, item.kind, item.id, item.name, () => setReported(prev => new Set(prev).add(item.id)))}
              disabled={done}
              accessibilityRole="button"
              accessibilityState={{ disabled: done }}
              android_ripple={{ color: c.surface3 }}
              style={({ pressed }) => [
                styles.row,
                { backgroundColor: pressed ? c.surfaceElevated : c.surface, borderColor: isDark ? 'transparent' : c.border },
                index === 0 ? styles.first : { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
                index === (rows?.length ?? 0) - 1 && styles.last,
              ]}
            >
              <Text style={[styles.name, { color: c.textPrimary }]}>{item.name}</Text>
              <Text style={[styles.meta, { color: c.textMuted }]}>
                {done ? t('reportName.reported') : item.kind === 'LEAGUE' ? t('reportName.leagueName') : ''}
              </Text>
            </Pressable>
          )
        }}
        ListEmptyComponent={
          <Card style={styles.state}>
            <Text style={[styles.stateTitle, { color: c.textPrimary }]}>{t(failed ? 'league.membersError' : 'reportName.empty')}</Text>
            {failed && <Button label={t('common.retry')} variant="outline" onPress={() => { setFailed(false); void load() }} style={{ marginTop: spacing.md }} />}
          </Card>
        }
      />
    </ScreenWrapper>
  )
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: spacing.md, paddingTop: spacing.sm, paddingBottom: 40 },
  hint: { fontSize: 14, paddingHorizontal: 4, paddingBottom: spacing.md },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, overflow: 'hidden',
    paddingHorizontal: spacing.md, paddingVertical: 10, borderLeftWidth: 1, borderRightWidth: 1,
  },
  first: { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, borderTopWidth: 1 },
  last: { borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg, borderBottomWidth: 1 },
  name: { flex: 1, fontSize: 16, fontWeight: '500' },
  meta: { fontSize: 13 },
  state: { alignItems: 'center', paddingVertical: spacing.lg },
  stateTitle: { fontSize: 16, fontWeight: '600', textAlign: 'center' },
})
