import React, { useCallback, useLayoutEffect, useState } from 'react'
import { Alert, FlatList, Platform, Pressable, Share, StyleSheet, Text, View } from 'react-native'
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import ScreenWrapper, { useRefreshControl } from '@/components/layout/ScreenWrapper'
import { Avatar, Badge, Button, Card, Icon, Loader } from '@/components/ui'
import { useAuthStore } from '@/store/authStore'
import { useReload } from '@/hooks/useReload'
import { useTheme } from '@/hooks/useTheme'
import { getConfig, getLeague, getMembers, getStandings, leaveLeague } from '@/api/leagues'
import HowPointsWorkSheet from '@/components/HowPointsWorkSheet'
import { radius, spacing, typography } from '@/theme/tokens'
import { getPlayedCalendar } from '@/api/f1data'
import { raceLabel, standingsRows, useShareCard } from '@/share/ShareCard'
import type { League, LeagueMember, LeagueScoringConfig, Standing } from '@/api/types'
import type { LeagueStackParamList } from '@/navigation/AppNavigator'
import { useT, type MessageId } from '@/i18n'
import { webAppUrl } from '@/lib/server'

// Invite links open the app when it is installed (#329), else the web app, which works logged out (#179).

type RoutePropType = RouteProp<LeagueStackParamList, 'LeagueDetail'>

/** Podium columns left to right: second, first, third. */
const PODIUM_ORDER = [1, 0, 2]
const PODIUM_STEP = [72, 52, 40]

export default function LeagueDetailScreen() {
  const { colors: c, isDark } = useTheme()
  const t = useT()
  const { params } = useRoute<RoutePropType>()
  const [league, setLeague] = useState<League | null>(null)
  const [standings, setStandings] = useState<Standing[]>([])
  const [standingsFailed, setStandingsFailed] = useState(false)
  // Standings carry user ids only; usernames come from the members endpoint.
  const [members, setMembers] = useState<LeagueMember[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [loadError, setLoadError] = useState<MessageId | null>(null)
  const [leaving, setLeaving] = useState(false)
  const [config, setConfig] = useState<LeagueScoringConfig | null>(null)
  const [rulesOpen, setRulesOpen] = useState(false)
  const navigation = useNavigation<NativeStackNavigationProp<LeagueStackParamList>>()
  const userId = useAuthStore(s => s.user?.id)
  const { host: shareHost, share: shareCard, sharing } = useShareCard()

  const load = useCallback(async () => {
    try {
      let failed = false
      const [l, s, m, cfg] = await Promise.all([
        getLeague(params.leagueId),
        getStandings(params.leagueId).catch(() => { failed = true; return [] as Standing[] }),
        getMembers(params.leagueId).catch(() => [] as LeagueMember[]),
        getConfig(params.leagueId).catch(() => null),
      ])
      setConfig(cfg)
      setLeague(l)
      setStandings(s)
      setStandingsFailed(failed)
      setMembers(m)
      setLoadError(null)
    } catch (e: unknown) {
      const status = (e as { response?: { status?: number } })?.response?.status
      // A league still on screen stays there when a refresh fails for lack of a connection.
      if (status === 403 || status === 404) setLeague(null)
      setLoadError(status === 403 ? 'league.private' : status === 404 ? 'league.notFound' : 'league.loadError')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [params.leagueId])

  useReload(load)
  const refreshControl = useRefreshControl(() => { setRefreshing(true); load() }, refreshing)

  // The bar shows the league's name; a notification may open this screen with the id only.
  useLayoutEffect(() => {
    if (league) navigation.setOptions({ title: league.name })
  }, [league, navigation])

  const retry = () => { setLoading(true); load() }

  const isAdmin = !!league && league.adminUserId === userId

  const backToLeagues = () => {
    // Back to the list (it is always below: the deep link and notifications put it there).
    navigation.popTo('Leagues')
  }

  const doLeave = async () => {
    setLeaving(true)
    try {
      await leaveLeague(params.leagueId)
      backToLeagues()
    } catch (e: unknown) {
      setLeaving(false)
      const status = (e as { response?: { status?: number } })?.response?.status
      if (status === 404) {
        Alert.alert(t('league.leave'), t('league.gone'))
        backToLeagues()
        return
      }
      Alert.alert(t('league.leave'), status === 409 ? t('league.leaveAdminFirst') : t('league.leaveError'))
    }
  }

  const openMembers = () => {
    if (league) navigation.navigate('LeagueMembers', { leagueId: league.id, leagueName: league.name })
  }

  // The member count may be stale, so the server has the final say (409 for an
  // admin who isn't the last member).
  const confirmLeave = () => {
    const lastMember = (league?.memberCount ?? 0) <= 1
    Alert.alert(
      t('league.leaveTitle'),
      isAdmin
        ? lastMember ? t('league.leaveLastBody') : t('league.leaveAdminFirst')
        : t('league.leaveBody'),
      isAdmin && !lastMember
        ? [{ text: t('common.cancel'), style: 'cancel' }, { text: t('league.goToMembers'), onPress: openMembers }]
        : [
            { text: t('common.cancel'), style: 'cancel' },
            { text: isAdmin ? t('league.deleteLeague') : t('league.leaveConfirm'), style: 'destructive', onPress: doLeave },
          ],
    )
  }

  // Everyone is already in the global league: nothing to invite to.
  const inviteKey = league && !league.global ? (league.visibility === 'PRIVATE' ? league.inviteCode : league.id) : null
  const shareInvite = () => {
    if (!league || !inviteKey) return
    const url = `${webAppUrl()}/join/${inviteKey}`
    // iOS shows `url` as its own item, so leave it out of the text; Android only reads `message`.
    Share.share(
      Platform.OS === 'ios'
        ? { title: league.name, message: t('league.inviteText', { league: league.name }), url }
        : { title: league.name, message: t('league.inviteTextUrl', { league: league.name, url }) },
    ).catch(() => Alert.alert(t('league.shareInvite'), t('league.shareFailed', { url })))
  }

  if (loading) return <ScreenWrapper header><Loader /></ScreenWrapper>

  if (!league) {
    return (
      <ScreenWrapper header>
        <Card style={styles.state}>
          <Text style={[styles.stateTitle, { color: c.textPrimary }]}>{t('league.unavailable')}</Text>
          <Text style={[styles.stateText, { color: c.textSecondary }]}>{t(loadError ?? 'league.loadError')}</Text>
          {loadError !== 'league.private' && loadError !== 'league.notFound' && (
            <Button label={t('common.retry')} variant="outline" onPress={retry} style={{ marginTop: spacing.md }} />
          )}
        </Card>
      </ScreenWrapper>
    )
  }

  const usernameById = new Map(members.map(m => [m.userId, m.username]))
  const usernameFor = (id: string) => usernameById.get(id) ?? t('league.unknownUser', { id: id.slice(0, 8) })
  const isMember = members.some(m => m.userId === userId)
  const leaderPoints = standings[0]?.totalPoints ?? 0
  // A podium only says something once the top three are not all level.
  const showPodium = standings.length >= 3 && standings[0].totalPoints > standings[2].totalPoints
  // The podium already shows the top three (as on the web).
  const listed = showPodium ? standings.slice(3) : standings
  const medal: Record<number, string> = { 1: c.gold, 2: c.silver, 3: c.bronze }

  /** "+12 last round"; lost bets can make a round negative. Null without a score in it (#353). */
  const roundText = (points: number | null | undefined) =>
    points == null ? null : t(points < 0 ? 'league.roundLoss' : 'league.roundGain', { points: Math.abs(points) })
  const roundA11y = (s: Standing) => [
    s.lastRoundPoints == null ? null : t('league.roundGainA11y', { points: s.lastRoundPoints }),
    s.rankChange ? t(s.rankChange > 0 ? 'league.placesUp' : 'league.placesDown', { places: Math.abs(s.rankChange) }) : null,
  ]
  /** Places gained or lost in the last scored round; the row's label says it in words. */
  const placesMoved = (change: number | null | undefined) => {
    if (!change) return null
    const color = change > 0 ? c.success : c.textMuted
    return (
      <View style={styles.moved}>
        <Icon name={change > 0 ? 'arrowUp' : 'arrowDown'} color={color} size={12} />
        <Text maxFontSizeMultiplier={1.2} style={[styles.movedText, { color }]}>{Math.abs(change)}</Text>
      </View>
    )
  }

  const shareStandings = () => {
    if (standings.length === 0) return
    void shareCard(async () => {
      // "after <race>": the latest finished race. Leave it out if the calendar fails.
      let title = t('league.standings')
      try {
        const calendar = await getPlayedCalendar()
        const last = calendar.races
          .filter(r => r.status === 'finished')
          .sort((a, b) => b.raceDateTime.localeCompare(a.raceDateTime))[0]
        if (last) title = t('league.standingsAfter', { race: raceLabel(last.name) })
      } catch { /* the image works without it */ }
      return {
        eyebrow: league.name,
        title,
        rows: standingsRows(standings, usernameFor, userId),
      }
    }, t('league.shareStandingsTitle', { league: league.name }))
  }

  const navRow = (label: string, onPress: () => void, first: boolean) => (
    <Pressable
      key={label}
      onPress={onPress}
      accessibilityRole="button"
      android_ripple={{ color: c.surface3 }}
      style={({ pressed }) => [
        styles.navRow,
        !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
        pressed && { backgroundColor: c.surfaceElevated },
      ]}
    >
      <Text style={[styles.navLabel, { color: c.textPrimary }]}>{label}</Text>
      <Icon name="chevronRight" color={c.textMuted} size={20} />
    </Pressable>
  )

  const openPicks = () => navigation.navigate('LeaguePicks', { leagueId: league.id, leagueName: league.name })
  /** A new league still waiting for its players. */
  const fresh = inviteKey !== null && league.memberCount <= 2
  const links: [string, () => void][] = []
  if (fresh && isMember) links.push([t('league.everyonesPicks'), openPicks])
  if (config) links.push([t('league.howPointsWork'), () => setRulesOpen(true)])
  if (isAdmin) links.push([t('league.scoringRules'), () => navigation.navigate('LeagueSettings', { leagueId: league.id, leagueName: league.name })])
  if (isAdmin && !league.global) links.push([t('league.membersTitle'), openMembers])

  const inviteCard = inviteKey && (
    <Card style={styles.invite}>
      {league.inviteCode && (
        <View
          accessible
          accessibilityLabel={`${t('leagues.inviteCode')}: ${league.inviteCode.split('').join(' ')}`}
          style={styles.codeRow}
        >
          <Text style={[styles.eyebrow, { color: c.textMuted }]}>{t('leagues.inviteCode')}</Text>
          <Text selectable maxFontSizeMultiplier={1.3} style={[styles.code, { color: c.textPrimary }]}>{league.inviteCode}</Text>
        </View>
      )}
      {fresh && <Button label={t('league.shareInvite')} onPress={shareInvite} fullWidth />}
    </Card>
  )

  const navCard = links.length > 0 && (
    <Card style={styles.navCard}>
      {links.map(([label, onPress], i) => navRow(label, onPress, i === 0))}
    </Card>
  )

  const header = (
    <View>
      <View style={styles.metaRow}>
        <Text style={[styles.leagueMeta, { color: c.textSecondary }]}>
          {t('leagues.members', { count: league.memberCount })} · {t(league.visibility === 'PRIVATE' ? 'leagues.private' : 'leagues.public')}
        </Text>
        {league.global && <Badge label={t('leagues.global')} />}
        {league.founding && <Badge label={t('leagues.founding')} />}
      </View>

      {/* Until friends are in, inviting them is the point of the page. */}
      {fresh ? inviteCard : (
        <View style={styles.actions}>
          {isMember && <Button label={t('league.everyonesPicks')} variant="secondary" onPress={openPicks} style={styles.action} />}
          {inviteKey && <Button label={t('league.shareInvite')} variant="outline" onPress={shareInvite} style={styles.action} />}
        </View>
      )}

      {/* Everyone's table is too long to look for these below it. */}
      {league.global && navCard && <View style={styles.topNav}>{navCard}</View>}

      <View style={styles.sectionHead}>
        <Text accessibilityRole="header" style={[styles.eyebrow, { color: c.textMuted }]}>{t('league.standings')}</Text>
        {standings.length > 0 && (
          <Pressable
            onPress={shareStandings}
            disabled={sharing}
            accessibilityRole="button"
            accessibilityLabel={t('league.shareStandings')}
            accessibilityState={{ busy: sharing, disabled: sharing }}
            style={({ pressed }) => [styles.shareLink, (pressed || sharing) && { opacity: 0.5 }]}
          >
            <Icon name="share" color={c.textSecondary} size={18} />
            <Text style={[styles.shareText, { color: c.textSecondary }]}>{t('league.share')}</Text>
          </Pressable>
        )}
      </View>

      {showPodium && (
        <View
          style={[styles.podium, styles.cardTop, listed.length === 0 && styles.cardBottom, { backgroundColor: c.surface, borderColor: isDark ? 'transparent' : c.border }]}
        >
          {PODIUM_ORDER.map(i => {
            const s = standings[i]
            const name = usernameFor(s.userId)
            const me = s.userId === userId
            return (
              <View
                key={s.userId}
                accessible
                accessibilityLabel={[
                  t('league.rankA11y', { rank: s.rank }), name, me ? t('league.you') : null, t('common.points', { count: s.totalPoints }),
                  ...roundA11y(s),
                ].filter(Boolean).join(', ')}
                style={styles.podiumCol}
              >
                <Avatar name={name} size={i === 0 ? 52 : 42} me={me} />
                <Text numberOfLines={1} style={[styles.podiumName, { color: c.textPrimary }]}>{name}</Text>
                {me && <Text style={[styles.you, { color: c.textMuted }]}>{t('league.you')}</Text>}
                <Text maxFontSizeMultiplier={1.3} style={[styles.podiumPoints, { color: c.textPrimary }]}>{s.totalPoints}</Text>
                {roundText(s.lastRoundPoints) && (
                  <Text maxFontSizeMultiplier={1.3} style={[styles.podiumRound, { color: c.textMuted }]}>{roundText(s.lastRoundPoints)}</Text>
                )}
                {placesMoved(s.rankChange)}
                <View style={[styles.step, { height: PODIUM_STEP[Math.min(s.rank, 3) - 1], backgroundColor: c.surface3, borderTopColor: medal[s.rank] ?? c.border }]}>
                  <Text maxFontSizeMultiplier={1.2} style={[styles.stepRank, { color: medal[s.rank] ?? c.textMuted }]}>{s.rank}</Text>
                </View>
              </View>
            )
          })}
        </View>
      )}
    </View>
  )

  const renderStanding = ({ item, index }: { item: Standing; index: number }) => {
    const username = usernameFor(item.userId)
    const me = item.userId === userId
    const gap = leaderPoints - item.totalPoints
    const first = index === 0 && !showPodium
    const last = index === listed.length - 1
    return (
      <View
        accessible
        accessibilityLabel={[
          t('league.rankA11y', { rank: item.rank }), username, me ? t('league.you') : null,
          t('common.points', { count: item.totalPoints }),
          ...roundA11y(item),
          gap > 0 ? t('league.gapBehind', { points: gap }) : null,
          item.seasonPoints > 0 ? t('league.seasonPoints', { points: item.seasonPoints }) : null,
        ].filter(Boolean).join(', ')}
        style={[
          styles.row,
          { backgroundColor: me ? c.surface3 : c.surface, borderColor: isDark ? 'transparent' : c.border },
          first && styles.cardTop,
          last && styles.cardBottom,
          !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
        ]}
      >
        {/* Own row: a neutral bar and a tint; the avatar keeps its "you" ring. */}
        {me && <View style={[styles.meBar, { backgroundColor: c.textPrimary }]} />}
        <View style={styles.rankCol}>
          <Text maxFontSizeMultiplier={1.2} style={[styles.rank, { color: medal[item.rank] ?? c.textSecondary }]}>{item.rank}</Text>
          {placesMoved(item.rankChange)}
        </View>
        <Avatar name={username} size={32} me={me} />
        <View style={styles.rowInfo}>
          <Text numberOfLines={1} style={[styles.name, { color: c.textPrimary }]}>
            {username}{me && <Text style={[styles.you, { color: c.textMuted }]}>{`  ${t('league.you')}`}</Text>}
          </Text>
          {roundText(item.lastRoundPoints) && (
            <Text numberOfLines={1} style={[styles.sub, { color: c.textMuted }]}>{roundText(item.lastRoundPoints)}</Text>
          )}
          {item.seasonPoints > 0 && (
            <Text numberOfLines={1} style={[styles.sub, { color: c.textMuted }]}>{t('league.seasonPoints', { points: item.seasonPoints })}</Text>
          )}
        </View>
        {gap > 0 && <Text maxFontSizeMultiplier={1.3} style={[styles.gap, { color: c.textMuted }]}>{t('league.gap', { points: gap })}</Text>}
        {/* Points are neutral: red is for the primary action and Live only. */}
        <Text maxFontSizeMultiplier={1.3} style={[styles.points, { color: c.textPrimary }]}>{item.totalPoints}</Text>
      </View>
    )
  }

  return (
    <ScreenWrapper padded={false} header list>
      <FlatList
        data={listed}
        contentInsetAdjustmentBehavior="automatic"
        refreshControl={refreshControl}
        keyExtractor={s => s.userId}
        renderItem={renderStanding}
        ListHeaderComponent={header}
        contentContainerStyle={styles.list}
        ListEmptyComponent={showPodium ? undefined : (
          <Card style={styles.state}>
            {standingsFailed ? (
              <>
                <Text style={[styles.stateTitle, { color: c.textPrimary }]}>{t('league.standingsError')}</Text>
                <Button label={t('common.retry')} variant="outline" onPress={retry} style={{ marginTop: spacing.md }} />
              </>
            ) : (
              <>
                <Text style={[styles.stateTitle, { color: c.textPrimary }]}>{t('league.noStandingsTitle')}</Text>
                <Text style={[styles.stateText, { color: c.textSecondary }]}>{t('league.noStandingsBody')}</Text>
              </>
            )}
          </Card>
        )}
        ListFooterComponent={
          <View style={styles.footer}>
            {!fresh && league.inviteCode && inviteCard}
            {!league.global && navCard}
            {!league.global && (isMember || members.length === 0) && (
              <Button label={t('league.leave')} variant="danger" onPress={confirmLeave} loading={leaving} fullWidth />
            )}
            <Button
              label={t('reportName.title')}
              variant="ghost"
              onPress={() => navigation.navigate('ReportName', { leagueId: league.id, leagueName: league.name, global: !!league.global })}
              fullWidth
            />
          </View>
        }
      />
      {config && (
        <HowPointsWorkSheet visible={rulesOpen} onClose={() => setRulesOpen(false)}
          leagues={[{ id: league.id, name: league.name, config }]} />
      )}
      {shareHost}
    </ScreenWrapper>
  )
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: spacing.md, paddingBottom: 40 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm },
  leagueMeta: { fontSize: 14 },
  eyebrow: { fontFamily: typography.display, fontSize: 13, letterSpacing: 1.1, textTransform: 'uppercase' },

  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  action: { flex: 1, paddingHorizontal: spacing.sm },
  invite: { marginTop: spacing.md, gap: 12 },
  codeRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  code: { fontFamily: typography.displayBold, fontSize: 26, letterSpacing: 3 },

  navCard: { marginBottom: spacing.md, padding: 0, overflow: 'hidden' },
  topNav: { marginTop: spacing.md, marginBottom: -spacing.md },
  navRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 52, paddingHorizontal: spacing.md },
  navLabel: { fontSize: 16, fontWeight: '500' },

  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.md, paddingHorizontal: 4 },
  shareLink: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, minWidth: 44, justifyContent: 'flex-end' },
  shareText: { fontSize: 14, fontWeight: '600' },

  cardTop: { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, borderTopWidth: 1 },
  cardBottom: { borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg, borderBottomWidth: 1 },

  podium: {
    flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm,
    paddingHorizontal: 12, paddingTop: 20, borderLeftWidth: 1, borderRightWidth: 1,
  },
  podiumCol: { flex: 1, alignItems: 'center' },
  podiumName: { fontSize: 14, fontWeight: '600', marginTop: 8, maxWidth: '100%' },
  podiumRound: { fontSize: 13, textAlign: 'center' },
  podiumPoints: { fontFamily: typography.displayBold, fontSize: 22, fontVariant: ['tabular-nums'] },
  step: { alignSelf: 'stretch', marginTop: 8, borderTopWidth: 3, borderTopLeftRadius: radius.md, borderTopRightRadius: radius.md, alignItems: 'center', paddingTop: 4 },
  stepRank: { fontFamily: typography.displayBold, fontSize: 30, lineHeight: 34 },

  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, overflow: 'hidden',
    paddingHorizontal: spacing.md, paddingVertical: 8, borderLeftWidth: 1, borderRightWidth: 1,
  },
  meBar: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 3 },
  rankCol: { width: 28, alignItems: 'center' },
  moved: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  movedText: { fontSize: 12, fontWeight: '600', fontVariant: ['tabular-nums'] },
  rank: { fontFamily: typography.displayBold, fontSize: 22, fontVariant: ['tabular-nums'] },
  rowInfo: { flex: 1 },
  name: { fontSize: 15, fontWeight: '500' },
  you: { fontSize: 13, fontWeight: '400' },
  sub: { fontSize: 13, marginTop: 1 },
  gap: { fontSize: 13, fontVariant: ['tabular-nums'] },
  points: { minWidth: 44, textAlign: 'right', fontFamily: typography.displayBold, fontSize: 24, fontVariant: ['tabular-nums'] },

  state: { marginTop: spacing.sm, alignItems: 'center', paddingVertical: spacing.lg },
  stateTitle: { fontSize: 16, fontWeight: '600', textAlign: 'center' },
  stateText: { fontSize: 14, textAlign: 'center', marginTop: 4 },
  footer: { marginTop: spacing.sm, gap: spacing.sm },
})
