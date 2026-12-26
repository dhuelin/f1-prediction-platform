import React, { useCallback, useState } from 'react'
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native'
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import ScreenWrapper, { useRefreshControl } from '@/components/layout/ScreenWrapper'
import { Avatar, Badge, Button, Card, Icon, Loader } from '@/components/ui'
import { useReload } from '@/hooks/useReload'
import { useTheme } from '@/hooks/useTheme'
import { getMembers, removeMember, transferAdmin } from '@/api/leagues'
import { useAuthStore } from '@/store/authStore'
import { radius, spacing } from '@/theme/tokens'
import type { LeagueMember } from '@/api/types'
import type { LeagueStackParamList } from '@/navigation/AppNavigator'
import { useT } from '@/i18n'

/** The admin's list of members (#389): tap one to make them admin or remove them. */
export default function LeagueMembersScreen() {
  const { colors: c, isDark } = useTheme()
  const t = useT()
  const { params: { leagueId, leagueName } } = useRoute<RouteProp<LeagueStackParamList, 'LeagueMembers'>>()
  const navigation = useNavigation<NativeStackNavigationProp<LeagueStackParamList>>()
  const userId = useAuthStore(s => s.user?.id)
  const [members, setMembers] = useState<LeagueMember[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)

  const load = useCallback(async () => {
    try { setMembers(await getMembers(leagueId)); setFailed(false) }
    catch { setFailed(true) }
    finally { setRefreshing(false) }
  }, [leagueId])
  useReload(load)
  const refreshControl = useRefreshControl(() => { setRefreshing(true); void load() }, refreshing)

  const makeAdmin = async (m: LeagueMember) => {
    setBusyId(m.userId)
    try {
      await transferAdmin(leagueId, m.userId)
      // No longer the admin: this list is not theirs any more.
      if (navigation.isFocused()) navigation.goBack()
    } catch {
      setBusyId(null)
      Alert.alert(t('league.makeAdmin'), t('league.makeAdminError'))
      // They may have left, or the league changed hands elsewhere.
      void load()
    }
  }
  const remove = async (m: LeagueMember) => {
    setBusyId(m.userId)
    try {
      await removeMember(leagueId, m.userId)
      await load()
    } catch {
      Alert.alert(t('league.removeMember'), t('league.removeMemberError'))
      void load()
    } finally {
      setBusyId(null)
    }
  }
  const choose = (m: LeagueMember) => Alert.alert(m.username, undefined, [
    {
      text: t('league.makeAdmin'),
      onPress: () => Alert.alert(t('league.makeAdmin'), t('league.makeAdminBody', { name: m.username, league: leagueName }), [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('league.makeAdmin'), onPress: () => { void makeAdmin(m) } },
      ]),
    },
    {
      text: t('league.removeMember'),
      style: 'destructive',
      onPress: () => Alert.alert(t('league.removeMember'), t('league.removeMemberBody', { name: m.username }), [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('league.removeMember'), style: 'destructive', onPress: () => { void remove(m) } },
      ]),
    },
    { text: t('common.cancel'), style: 'cancel' },
  ])

  if (!members && !failed) return <ScreenWrapper header><Loader /></ScreenWrapper>

  return (
    <ScreenWrapper padded={false} header list>
      <FlatList
        data={members ?? []}
        contentInsetAdjustmentBehavior="automatic"
        refreshControl={refreshControl}
        keyExtractor={m => m.userId}
        contentContainerStyle={styles.list}
        ListHeaderComponent={members && members.length > 1
          ? <Text style={[styles.hint, { color: c.textSecondary }]}>{t('league.membersHint')}</Text>
          : undefined}
        renderItem={({ item, index }) => {
          const me = item.userId === userId
          const fixed = me || item.isAdmin
          return (
            <Pressable
              onPress={() => choose(item)}
              disabled={fixed || busyId !== null}
              accessibilityRole={fixed ? undefined : 'button'}
              accessibilityState={{ busy: busyId === item.userId }}
              android_ripple={{ color: c.surface3 }}
              style={({ pressed }) => [
                styles.row,
                { backgroundColor: pressed ? c.surfaceElevated : c.surface, borderColor: isDark ? 'transparent' : c.border },
                index === 0 ? styles.first : { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
                index === (members?.length ?? 0) - 1 && styles.last,
                busyId === item.userId && { opacity: 0.5 },
              ]}
            >
              <Avatar name={item.username} size={32} me={me} />
              <Text numberOfLines={1} style={[styles.name, { color: c.textPrimary }]}>
                {item.username}{me && <Text style={[styles.you, { color: c.textMuted }]}>{`  ${t('league.you')}`}</Text>}
              </Text>
              {item.isAdmin && <View><Badge label={t('league.admin')} /></View>}
              {!fixed && <Icon name="chevronRight" color={c.textMuted} size={18} />}
            </Pressable>
          )
        }}
        ListEmptyComponent={
          <Card style={styles.state}>
            <Text style={[styles.stateTitle, { color: c.textPrimary }]}>{t('league.membersError')}</Text>
            <Button label={t('common.retry')} variant="outline" onPress={() => { setFailed(false); void load() }} style={{ marginTop: spacing.md }} />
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
    flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, overflow: 'hidden',
    paddingHorizontal: spacing.md, paddingVertical: 10, borderLeftWidth: 1, borderRightWidth: 1,
  },
  first: { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, borderTopWidth: 1 },
  last: { borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg, borderBottomWidth: 1 },
  name: { flex: 1, fontSize: 16, fontWeight: '600' },
  you: { fontSize: 13, fontWeight: '400' },
  state: { alignItems: 'center', paddingVertical: spacing.lg },
  stateTitle: { fontSize: 16, fontWeight: '600', textAlign: 'center' },
})
