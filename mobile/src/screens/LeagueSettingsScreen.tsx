import React, { useEffect, useState } from 'react'
import { Alert, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native'
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import ScreenWrapper from '@/components/layout/ScreenWrapper'
import { Button, Card, Loader, TextInput } from '@/components/ui'
import { useTheme } from '@/hooks/useTheme'
import { getConfig, updateConfig } from '@/api/leagues'
import { getCurrentSeasonCalendar, getSeasonCalendar } from '@/api/f1data'
import { spacing, typography } from '@/theme/tokens'
import type { LeagueScoringConfig } from '@/api/types'
import type { LeagueStackParamList } from '@/navigation/AppNavigator'

type RoutePropType = RouteProp<LeagueStackParamList, 'LeagueSettings'>

interface Tier { offset: number; points: number }

const BETS = [
  { key: 'fastestLap', label: 'Fastest lap' },
  { key: 'dnfDsqDns', label: 'DNF / DSQ / DNS' },
  { key: 'scDeployed', label: 'Safety car deployed' },
  { key: 'scCount', label: 'Safety car count' },
] as const

function parseTiers(json: string): Tier[] {
  try {
    const raw = JSON.parse(json) as Tier[]
    return Array.isArray(raw) ? raw.filter(t => Number.isFinite(t.offset) && Number.isFinite(t.points)) : []
  } catch { return [] }
}

function parseBets(json: string): Record<string, boolean> {
  try { return JSON.parse(json || '{}') as Record<string, boolean> } catch { return {} }
}

/** Whole number from a text field, or null when it isn't one in range. */
function int(text: string, min: number, max: number): number | null {
  if (!/^\d+$/.test(text.trim())) return null
  const n = Number.parseInt(text, 10)
  return n >= min && n <= max ? n : null
}

/** League admin: change the scoring rules from the next race on (#221). */
export default function LeagueSettingsScreen() {
  const { colors: c } = useTheme()
  const { params } = useRoute<RoutePropType>()
  const navigation = useNavigation<NativeStackNavigationProp<LeagueStackParamList>>()

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  // null = every race this season has locked: rules can change once next season's calendar is out.
  const [nextRace, setNextRace] = useState<{ round: number; name: string } | null>(null)

  const [depth, setDepth] = useState('')
  const [exact, setExact] = useState('')
  const [inRange, setInRange] = useState('')
  const [tiers, setTiers] = useState<{ offset: number; points: string }[]>([])
  const [multiplier, setMultiplier] = useState('')
  const [bets, setBets] = useState<Record<string, boolean>>({})
  const [sprints, setSprints] = useState(true)
  const [maxStake, setMaxStake] = useState('')
  const [seasonPicks, setSeasonPicks] = useState(true)
  const [seasonPoints, setSeasonPoints] = useState('20')

  const fill = (cfg: LeagueScoringConfig) => {
    setDepth(String(cfg.predictionDepth))
    setExact(String(cfg.exactPositionPoints))
    setInRange(String(cfg.inRangePoints))
    setTiers(parseTiers(cfg.offsetTiers).map(t => ({ offset: t.offset, points: String(t.points) })))
    setMultiplier(String(cfg.betMultiplier))
    setBets(parseBets(cfg.activeBets))
    setSprints(cfg.sprintScoringEnabled)
    setMaxStake(cfg.maxStakePerBet == null ? '' : String(cfg.maxStakePerBet))
    setSeasonPicks(cfg.seasonPicksEnabled ?? true)
    setSeasonPoints(String(cfg.seasonPickPoints ?? 20))
  }

  const load = async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const [cfg, cal] = await Promise.all([getConfig(params.leagueId), getCurrentSeasonCalendar()])
      fill(cfg)
      // Rules change from the first race whose predictions haven't locked (the
      // sprint locks first on a sprint weekend), so a weekend already predicted
      // keeps its rules. The server enforces the same.
      // Between seasons that is next season's round 1, once its calendar is out (#298).
      const now = Date.now()
      const firstOpen = (races: typeof cal.races) => [...races]
        .sort((a, b) => a.round - b.round)
        .find(r => new Date(r.sprintLockDateTime ?? r.qualifyingDateTime).getTime() > now)
      let upcoming = firstOpen(cal.races)
      if (!upcoming) upcoming = firstOpen((await getSeasonCalendar(cal.season + 1)).races)
      setNextRace(upcoming ? { round: upcoming.round, name: upcoming.name } : null)
    } catch {
      setLoadError('Couldn’t load the scoring rules. Check your connection and try again.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void load() }, [params.leagueId]) // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    if (!nextRace) return setFormError('This season’s races have all locked. You can change the rules once next season’s calendar is out.')
    const d = int(depth, 1, 20)
    const e = int(exact, 0, 100)
    const r = int(inRange, 0, 100)
    const tierPoints = tiers.map(t => int(t.points, 0, 100))
    const mText = multiplier.trim().replace(',', '.')
    const m = /^\d+(\.\d+)?$/.test(mText) ? Number.parseFloat(mText) : Number.NaN
    const stake = maxStake.trim() === '' ? null : int(maxStake, 1, 10000)
    const sp = int(seasonPoints, 0, 100)
    if (d === null) return setFormError('Drivers to rank must be a whole number from 1 to 20.')
    if (e === null || r === null || sp === null || tierPoints.some(p => p === null)) return setFormError('Points must be whole numbers from 0 to 100.')
    if (!Number.isFinite(m) || m < 1 || m > 10) return setFormError('Bet multiplier must be between 1 and 10.')
    if (maxStake.trim() !== '' && stake === null) return setFormError('Max stake must be a whole number of 1 or more, or empty for no limit.')
    setFormError(null)
    setSaving(true)
    try {
      await updateConfig(params.leagueId, nextRace.round, {
        predictionDepth: d,
        exactPositionPoints: e,
        inRangePoints: r,
        offsetTiers: JSON.stringify(tiers.map((t, i) => ({ offset: t.offset, points: tierPoints[i] }))),
        betMultiplier: Math.round(m * 10) / 10,
        // A missing key counts as on server-side, so read it that way here too.
        activeBets: JSON.stringify(Object.fromEntries(BETS.map(b => [b.key, bets[b.key] !== false]))),
        sprintScoringEnabled: sprints,
        maxStakePerBet: stake,
        seasonPicksEnabled: seasonPicks,
        seasonPickPoints: sp,
      })
      Alert.alert('Scoring rules saved', `They apply from round ${nextRace.round}, ${nextRace.name}.`)
      navigation.goBack()
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number; data?: { message?: string } } })?.response
      setFormError(status?.status === 403
        ? 'Only the league admin can change the scoring rules.'
        : status?.status === 422
          ? 'That race has locked in the meantime. Go back and open the rules again.'
          : status?.data?.message ?? 'Couldn’t save the scoring rules. Try again.')
    } finally {
      setSaving(false)
    }
  }

  const back = (
    <TouchableOpacity onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel="Back"
      hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} style={styles.back}>
      <Text style={{ color: c.primary, fontSize: typography.sizes.base }}>‹ Back</Text>
    </TouchableOpacity>
  )

  if (loading) return <Loader />

  if (loadError) {
    return (
      <ScreenWrapper>
        <View style={{ padding: spacing.lg, gap: spacing.md }}>
          {back}
          <Text style={{ color: c.textSecondary, fontSize: typography.sizes.base }}>{loadError}</Text>
          <Button label="Try again" onPress={() => void load()} />
        </View>
      </ScreenWrapper>
    )
  }

  const switchRow = (label: string, value: boolean, onChange: (v: boolean) => void, hint?: string) => (
    <View style={styles.switchRow} key={label}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: c.textPrimary, fontSize: typography.sizes.base }}>{label}</Text>
        {hint && <Text style={{ color: c.textSecondary, fontSize: typography.sizes.sm, marginTop: 2 }}>{hint}</Text>}
      </View>
      <Switch value={value} onValueChange={onChange} accessibilityLabel={label} />
    </View>
  )

  return (
    <ScreenWrapper>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {back}
        <Text style={[styles.title, { color: c.textPrimary }]}>Scoring rules</Text>
        <Text style={{ color: c.textSecondary, fontSize: typography.sizes.sm, marginBottom: spacing.md }}>
          {params.leagueName}. {nextRace
            ? `Changes apply from round ${nextRace.round}, ${nextRace.name}; races already predicted keep their rules.`
            : 'Every race this season has locked. You can change the rules once next season’s calendar is out.'}
        </Text>

        <Card style={styles.card}>
          <Text style={[styles.section, { color: c.textMuted }]}>RANKING</Text>
          <TextInput label="Drivers to rank (1–20)" value={depth} onChangeText={setDepth} keyboardType="number-pad" />
          <TextInput label="Points for the exact position" value={exact} onChangeText={setExact} keyboardType="number-pad" />
          {tiers.map((t, i) => (
            <TextInput
              key={t.offset}
              label={`Points when ${t.offset} place${t.offset === 1 ? '' : 's'} off`}
              value={t.points}
              keyboardType="number-pad"
              onChangeText={v => setTiers(prev => prev.map((x, j) => (j === i ? { ...x, points: v } : x)))}
            />
          ))}
          <TextInput label="Points for a driver in your top N, further off" value={inRange} onChangeText={setInRange} keyboardType="number-pad" />
          {switchRow('Score sprints', sprints, setSprints, 'Sprint weekends get their own prediction.')}
        </Card>

        <Card style={styles.card}>
          <Text style={[styles.section, { color: c.textMuted }]}>BONUS BETS</Text>
          {BETS.map(b => switchRow(b.label, bets[b.key] !== false, v => setBets(prev => ({ ...prev, [b.key]: v }))))}
          <TextInput label="Multiplier on a won bet (1–10)" value={multiplier} onChangeText={setMultiplier} keyboardType="decimal-pad" />
          <TextInput label="Max stake per bet (empty = no limit)" value={maxStake} onChangeText={setMaxStake} keyboardType="number-pad" />
        </Card>

        <Card style={styles.card}>
          <Text style={[styles.section, { color: c.textMuted }]}>SEASON PICKS</Text>
          {switchRow('Count season picks', seasonPicks, setSeasonPicks, 'Top 3 of both championships, scored with the rules in force at the last race.')}
          {seasonPicks && (
            <TextInput label="Points per pick in its exact place (half in the top 3 elsewhere)" value={seasonPoints} onChangeText={setSeasonPoints} keyboardType="number-pad" />
          )}
        </Card>

        {formError && (
          <Text style={{ color: c.error, fontSize: typography.sizes.sm, marginBottom: spacing.sm }} accessibilityLiveRegion="polite" accessibilityRole="alert">
            {formError}
          </Text>
        )}
        <Button label="Save rules" onPress={() => void save()} loading={saving} disabled={!nextRace} fullWidth />
      </ScrollView>
    </ScreenWrapper>
  )
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, paddingBottom: 48 },
  back: { alignSelf: 'flex-start', marginBottom: spacing.sm, minHeight: 44, justifyContent: 'center' },
  title: { fontSize: typography.sizes['2xl'], fontWeight: '700', marginBottom: spacing.xs },
  card: { marginBottom: spacing.md, gap: spacing.xs },
  section: { fontSize: typography.sizes.xs, fontWeight: '700', letterSpacing: 1.5, marginBottom: spacing.sm },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
})
