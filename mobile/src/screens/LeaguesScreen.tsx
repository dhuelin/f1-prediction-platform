import React, { useCallback, useState } from 'react'
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { NativeStackNavigationProp } from '@react-navigation/native-stack'
import ScreenWrapper, { useRefreshControl } from '@/components/layout/ScreenWrapper'
import { Badge, Button, Card, Loader } from '@/components/ui'
import Icon from '@/components/ui/Icon'
import { useReload } from '@/hooks/useReload'
import { useTheme } from '@/hooks/useTheme'
import { getMyLeagues } from '@/api/leagues'
import { radius, spacing, typography } from '@/theme/tokens'
import type { League } from '@/api/types'
import { useT } from '@/i18n'
import type { LeagueStackParamList } from '@/navigation/AppNavigator'

type Nav = NativeStackNavigationProp<LeagueStackParamList, 'Leagues'>

export default function LeaguesScreen() {
  const { colors: c, isDark } = useTheme()
  const t = useT()
  const navigation = useNavigation<Nav>()
  const [leagues, setLeagues] = useState<League[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)

  const load = async () => {
    try { setLeagues(await getMyLeagues()); setLoadFailed(false) }
    catch { setLoadFailed(true) }
    finally { setLoading(false); setRefreshing(false) }
  }

  // Reload on focus so a league you just left, joined or created shows up correctly.
  useReload(useCallback(() => { void load() }, []))
  const refreshControl = useRefreshControl(() => { setRefreshing(true); load() }, refreshing)

  if (loading) return <Loader />

  return (
    <ScreenWrapper padded={false} header list>
      <FlatList
        data={leagues}
        contentInsetAdjustmentBehavior="automatic"
        refreshControl={refreshControl}
        keyExtractor={l => l.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={styles.header}>
            <View style={styles.headerActions}>
              <Button label={t('leagues.joinWithCode')} onPress={() => navigation.navigate('JoinLeague')} variant="outline" style={styles.headerBtn} />
              <Button label={t('leagues.createTitle')} onPress={() => navigation.navigate('CreateLeague')} variant="secondary" style={styles.headerBtn} />
            </View>
            <Button label={t('leagues.browse')} onPress={() => navigation.navigate('BrowseLeagues')} variant="outline" fullWidth style={{ marginTop: spacing.sm }} />
            {leagues.length > 0 && (
              <Text accessibilityRole="header" style={[styles.sectionLabel, { color: c.textMuted }]}>{t('leagues.myLeagues')}</Text>
            )}
          </View>
        }
        renderItem={({ item, index }) => {
          const first = index === 0
          const last = index === leagues.length - 1
          const meta = `${t('leagues.members', { count: item.memberCount })} · ${t(item.visibility === 'PRIVATE' ? 'leagues.private' : 'leagues.public')}`
          return (
            <Pressable
              onPress={() => navigation.navigate('LeagueDetail', { leagueId: item.id, leagueName: item.name })}
              accessibilityRole="button"
              android_ripple={{ color: c.surface3 }}
              accessibilityLabel={[item.name, meta, item.global ? t('leagues.global') : null, item.founding ? t('leagues.founding') : null].filter(Boolean).join(', ')}
              style={({ pressed }) => [
                styles.row,
                { backgroundColor: pressed ? c.surfaceElevated : c.surface, borderColor: isDark ? 'transparent' : c.border },
                first && styles.rowFirst,
                last && styles.rowLast,
                !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text style={[styles.leagueName, { color: c.textPrimary }]} numberOfLines={1}>{item.name}</Text>
                <Text style={[styles.leagueMeta, { color: c.textMuted }]} numberOfLines={1}>{meta}</Text>
                {(item.global || item.founding) && (
                  <View style={{ marginTop: 6, flexDirection: 'row', gap: 6 }}>
                    {item.global && <Badge label={t('leagues.global')} />}
                    {item.founding && <Badge label={t('leagues.founding')} />}
                  </View>
                )}
              </View>
              <Icon name="chevronRight" color={c.textMuted} size={20} />
            </Pressable>
          )
        }}
        ListEmptyComponent={
          <Card style={styles.state}>
            {loadFailed ? (
              <>
                <Text style={[styles.stateTitle, { color: c.textPrimary }]}>{t('leagues.loadError')}</Text>
                <Button label={t('common.retry')} variant="outline" onPress={() => { setLoading(true); load() }} style={{ marginTop: spacing.md }} />
              </>
            ) : (
              <>
                <Text style={[styles.stateTitle, { color: c.textPrimary }]}>{t('leagues.empty')}</Text>
                <Text style={[styles.stateText, { color: c.textSecondary }]}>{t('leagues.emptyBody')}</Text>
              </>
            )}
          </Card>
        }
      />

    </ScreenWrapper>
  )
}

const styles = StyleSheet.create({
  header: { paddingTop: spacing.sm, paddingBottom: spacing.sm },
  headerActions: { flexDirection: 'row', gap: spacing.sm },
  headerBtn: { flex: 1, paddingHorizontal: spacing.sm },
  sectionLabel: { fontFamily: typography.display, fontSize: 13, letterSpacing: 1.1, textTransform: 'uppercase', marginTop: spacing.lg, paddingHorizontal: 4 },
  list: { paddingHorizontal: spacing.md, paddingBottom: 40 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, overflow: 'hidden',
    paddingHorizontal: spacing.md, paddingVertical: 12, borderLeftWidth: 1, borderRightWidth: 1,
  },
  rowFirst: { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, borderTopWidth: 1 },
  rowLast: { borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg, borderBottomWidth: 1 },
  leagueName: { fontSize: 16, fontWeight: '600' },
  leagueMeta: { fontSize: 13, marginTop: 2 },
  state: { marginTop: spacing.lg, alignItems: 'center', paddingVertical: spacing.lg },
  stateTitle: { fontSize: 16, fontWeight: '600', textAlign: 'center' },
  stateText: { fontSize: 14, textAlign: 'center', marginTop: 4 },
})
