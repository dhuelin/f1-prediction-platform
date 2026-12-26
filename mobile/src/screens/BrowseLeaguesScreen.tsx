import React, { useCallback, useState } from 'react'
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import ScreenWrapper, { useRefreshControl } from '@/components/layout/ScreenWrapper'
import { Badge, Button, Card, Icon, Loader } from '@/components/ui'
import { useReload } from '@/hooks/useReload'
import { useTheme } from '@/hooks/useTheme'
import { getMyLeagues, getPublicLeagues } from '@/api/leagues'
import { radius, spacing } from '@/theme/tokens'
import type { League } from '@/api/types'
import type { LeagueStackParamList } from '@/navigation/AppNavigator'
import { useT } from '@/i18n'

/** Public leagues the player is not in yet (#389). A tap opens the same Join sheet as an invite link. */
export default function BrowseLeaguesScreen() {
  const { colors: c, isDark } = useTheme()
  const t = useT()
  const navigation = useNavigation<NativeStackNavigationProp<LeagueStackParamList>>()
  const [leagues, setLeagues] = useState<League[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [refreshing, setRefreshing] = useState(false)

  const load = useCallback(async () => {
    try {
      const [all, mine] = await Promise.all([getPublicLeagues(), getMyLeagues()])
      const joined = new Set(mine.map(l => l.id))
      setLeagues(all.filter(l => !joined.has(l.id)).sort((a, b) => b.memberCount - a.memberCount))
      setFailed(false)
    } catch { setFailed(true) }
    finally { setRefreshing(false) }
  }, [])
  useReload(load)
  const refreshControl = useRefreshControl(() => { setRefreshing(true); void load() }, refreshing)

  if (!leagues && !failed) return <ScreenWrapper header><Loader /></ScreenWrapper>

  return (
    <ScreenWrapper padded={false} header list>
      <FlatList
        data={leagues ?? []}
        contentInsetAdjustmentBehavior="automatic"
        refreshControl={refreshControl}
        keyExtractor={l => l.id}
        contentContainerStyle={styles.list}
        renderItem={({ item, index }) => (
          <Pressable
            onPress={() => navigation.navigate('JoinLeague', { code: item.id })}
            accessibilityRole="button"
            android_ripple={{ color: c.surface3 }}
            style={({ pressed }) => [
              styles.row,
              { backgroundColor: pressed ? c.surfaceElevated : c.surface, borderColor: isDark ? 'transparent' : c.border },
              index === 0 ? styles.first : { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
              index === (leagues?.length ?? 0) - 1 && styles.last,
            ]}
          >
            <View style={{ flex: 1 }}>
              <Text style={[styles.name, { color: c.textPrimary }]} numberOfLines={1}>{item.name}</Text>
              <Text style={[styles.meta, { color: c.textMuted }]}>{t('leagues.members', { count: item.memberCount })}</Text>
            </View>
            {item.founding && <View><Badge label={t('leagues.founding')} /></View>}
            <Icon name="chevronRight" color={c.textMuted} size={20} />
          </Pressable>
        )}
        ListEmptyComponent={
          <Card style={styles.state}>
            {failed ? (
              <>
                <Text style={[styles.stateTitle, { color: c.textPrimary }]}>{t('leagues.browseError')}</Text>
                <Button label={t('common.retry')} variant="outline" onPress={() => { setFailed(false); void load() }} style={{ marginTop: spacing.md }} />
              </>
            ) : (
              <>
                <Text style={[styles.stateTitle, { color: c.textPrimary }]}>{t('leagues.browseEmptyTitle')}</Text>
                <Text style={[styles.stateText, { color: c.textSecondary }]}>{t('leagues.browseEmptyBody')}</Text>
              </>
            )}
          </Card>
        }
      />
    </ScreenWrapper>
  )
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: spacing.md, paddingTop: spacing.sm, paddingBottom: 40 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, overflow: 'hidden',
    paddingHorizontal: spacing.md, paddingVertical: 12, borderLeftWidth: 1, borderRightWidth: 1,
  },
  first: { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, borderTopWidth: 1 },
  last: { borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg, borderBottomWidth: 1 },
  name: { fontSize: 16, fontWeight: '600' },
  meta: { fontSize: 13, marginTop: 2 },
  state: { alignItems: 'center', paddingVertical: spacing.lg },
  stateTitle: { fontSize: 16, fontWeight: '600', textAlign: 'center' },
  stateText: { fontSize: 14, textAlign: 'center', marginTop: 4 },
})
