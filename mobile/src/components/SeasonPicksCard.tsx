import React, { useCallback, useEffect, useRef, useState } from 'react'
import { AccessibilityInfo, ActivityIndicator, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useFocusEffect } from '@react-navigation/native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Button, Card } from '@/components/ui'
import { useTheme } from '@/hooks/useTheme'
import { getCurrentSeasonPicks, saveSeasonPicks } from '@/api/predictions'
import { spacing, typography } from '@/theme/tokens'
import { askForPushAfterPicks } from '@/notifications/push'
import type { SeasonPicks } from '@/api/types'
import { useT, type MessageId } from '@/i18n'
import { LOCALE } from '@/i18n/locale'

const PLACES: MessageId[] = ['season.champion', 'season.second', 'season.third']

type Option = { value: string; label: string; detail?: string }
type Picking = { kind: 'driver' | 'team'; index: number } | null

function formatLock(iso: string): string {
  return new Date(iso).toLocaleString(LOCALE, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

/**
 * Season picks (#216): the top 3 of both championships, open until the
 * opener's first qualifying and scored in every league after the last race.
 */
export default function SeasonPicksCard({ onLoaded }: {
  /** The picks after each load and save; null when loading failed. Must be stable. */
  onLoaded?: (data: SeasonPicks | null) => void
}) {
  const { colors: c } = useTheme()
  const t = useT()
  const [data, setData] = useState<SeasonPicks | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [drivers, setDrivers] = useState<string[]>(['', '', ''])
  const [teams, setTeams] = useState<string[]>(['', '', ''])
  const [picking, setPicking] = useState<Picking>(null)
  const [saving, setSaving] = useState(false)
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null)
  // Unsaved changes survive switching tabs: a focus reload only runs without them.
  const dirty = useRef(false)

  const load = useCallback(async () => {
    dirty.current = false
    setLoadError(false)
    try {
      const d = await getCurrentSeasonPicks()
      setData(d)
      onLoaded?.(d)
      setDrivers(d.drivers.length === 3 ? d.drivers : ['', '', ''])
      setTeams(d.constructors.length === 3 ? d.constructors : ['', '', ''])
    } catch {
      setLoadError(true)
      onLoaded?.(null)
    }
  }, [onLoaded])

  useFocusEffect(useCallback(() => { if (!dirty.current) void load() }, [load]))

  useEffect(() => {
    if (status) AccessibilityInfo.announceForAccessibility(status.text)
  }, [status])

  const label = (text: string) => (
    <Text style={[styles.cardLabel, { color: c.textMuted }]} accessibilityRole="header">{text}</Text>
  )

  if (loadError) {
    return (
      <Card style={styles.card}>
        {label(t('season.title'))}
        <Text style={{ color: c.textSecondary, fontSize: typography.sizes.sm }}>{t('season.loadError')}</Text>
        <Button label={t('common.retry')} variant="outline" onPress={() => void load()} style={{ marginTop: spacing.sm }} />
      </Card>
    )
  }
  if (!data) {
    return (
      <Card style={styles.card}>
        {label(t('season.title'))}
        <View accessible accessibilityLabel={t('season.loading')} style={{ paddingVertical: spacing.md }}>
          <ActivityIndicator color={c.primary} />
        </View>
      </Card>
    )
  }

  const nameOf = new Map(data.driverOptions.map(d => [d.code, d.name]))
  const title = t('season.titleYear', { season: data.season })

  if (data.locked) {
    return (
      <Card style={styles.card}>
        {label(t('season.titleLocked', { season: data.season }))}
        {data.drivers.length === 0 ? (
          <Text style={{ color: c.textSecondary, fontSize: typography.sizes.sm }}>
            {t('season.noneLocked')}
          </Text>
        ) : (
          <>
            <PickSummary title={t('season.drivers')} picks={data.drivers.map(d => nameOf.get(d) ?? d)} />
            <PickSummary title={t('season.constructors')} picks={data.constructors} />
            <Text style={{ color: c.textMuted, fontSize: typography.sizes.xs }}>{t('season.scoredLater')}</Text>
          </>
        )}
      </Card>
    )
  }

  if (data.driverOptions.length === 0) {
    return (
      <Card style={styles.card}>
        {label(title)}
        <Text style={{ color: c.textSecondary, fontSize: typography.sizes.sm }}>
          {t('season.noLineupBody')}
        </Text>
      </Card>
    )
  }

  const driverOptions: Option[] = data.driverOptions.map(d => ({ value: d.code, label: d.name, detail: d.team }))
  const teamOptions: Option[] = data.constructorOptions.map(team => ({ value: team, label: team }))
  const complete = drivers.every(Boolean) && teams.every(Boolean)
  const unchanged = data.drivers.join() === drivers.join() && data.constructors.join() === teams.join()

  const save = async () => {
    setSaving(true)
    setStatus(null)
    try {
      const d = await saveSeasonPicks(data.season, drivers, teams)
      setData(d)
      onLoaded?.(d)
      dirty.current = false
      setStatus({ ok: true, text: t('season.saved') })
      void askForPushAfterPicks({
        title: t('push.askTitle'), body: t('push.askBody'), yes: t('push.askYes'), no: t('push.askNo'),
      })
    } catch (err: unknown) {
      const code = (err as { response?: { status?: number } })?.response?.status
      setStatus({ ok: false, text: code === 409 ? t('season.lockedError') : t('season.saveError') })
      if (code === 409) void load()
    } finally {
      setSaving(false)
    }
  }

  const choose = (value: string) => {
    if (!picking) return
    const set = picking.kind === 'driver' ? setDrivers : setTeams
    dirty.current = true
    setStatus(null)
    // Picking someone already in another place moves them here.
    set(prev => prev.map((x, j) => (j === picking.index ? value : x === value ? '' : x)))
    setPicking(null)
  }

  const groupName = (kind: 'driver' | 'team') => t(kind === 'driver' ? 'season.drivers' : 'season.constructors')

  const slot = (kind: 'driver' | 'team', index: number) => {
    const value = (kind === 'driver' ? drivers : teams)[index]
    const shown = kind === 'driver' ? nameOf.get(value) ?? value : value
    return (
      <Pressable
        key={`${kind}${index}`}
        onPress={() => setPicking({ kind, index })}
        accessibilityRole="button"
        accessibilityLabel={t('season.slotA11y', { group: groupName(kind), place: t(PLACES[index]), pick: shown || t('season.notChosen') })}
        accessibilityHint={t('season.slotHint')}
        style={[styles.slot, { borderColor: c.border, backgroundColor: c.surface }]}
      >
        <Text style={{ color: c.textMuted, width: 80, fontSize: typography.sizes.sm }}>{t(PLACES[index])}</Text>
        <Text style={{ flex: 1, color: shown ? c.textPrimary : c.textMuted, fontSize: typography.sizes.base }} numberOfLines={1}>
          {shown || t('season.choose')}
        </Text>
        <Text style={{ color: c.textMuted }}>›</Text>
      </Pressable>
    )
  }

  return (
    <Card style={styles.card}>
      {label(title)}
      <Text style={{ color: c.textSecondary, fontSize: typography.sizes.sm }}>
        {t('season.intro')}
      </Text>
      {data.lineupSeason < data.season && (
        <Text style={{ color: c.textMuted, fontSize: typography.sizes.xs }}>
          {t('season.oldLineup', { from: data.lineupSeason, season: data.season })}
        </Text>
      )}
      <Text style={{ color: c.textMuted, fontSize: typography.sizes.xs }}>
        {data.lockedAt ? t('season.locksAt', { when: formatLock(data.lockedAt) }) : t('season.locks')}
      </Text>

      <Text style={[styles.group, { color: c.textPrimary }]}>{t('season.drivers')}</Text>
      {PLACES.map((_, i) => slot('driver', i))}
      <Text style={[styles.group, { color: c.textPrimary }]}>{t('season.constructors')}</Text>
      {PLACES.map((_, i) => slot('team', i))}

      {status && (
        <Text style={{ color: status.ok ? c.success : c.error, fontSize: typography.sizes.sm }}>{status.text}</Text>
      )}
      <Button
        label={data.drivers.length === 0 ? t('season.save') : t('season.update')}
        onPress={() => void save()}
        loading={saving}
        disabled={!complete || unchanged || saving}
        // Home's one red fill is the hero's action.
        variant="outline"
        fullWidth
        style={{ marginTop: spacing.sm }}
      />

      <PickerSheet
        visible={picking !== null}
        title={picking ? t('season.sheetTitle', { group: groupName(picking.kind), place: t(PLACES[picking.index]) }) : ''}
        options={picking?.kind === 'team' ? teamOptions : driverOptions}
        selected={picking ? (picking.kind === 'driver' ? drivers : teams)[picking.index] : ''}
        onChoose={choose}
        onClose={() => setPicking(null)}
      />
    </Card>
  )
}

function PickSummary({ title, picks }: { title: string; picks: string[] }) {
  const { colors: c } = useTheme()
  const t = useT()
  return (
    <View accessible accessibilityLabel={`${title}: ${picks.map((p, i) => `${t(PLACES[i])} ${p}`).join(', ')}`}>
      <Text style={[styles.group, { color: c.textPrimary }]}>{title}</Text>
      {picks.map((p, i) => (
        <Text key={i} style={{ color: c.textSecondary, fontSize: typography.sizes.sm }}>
          <Text style={{ color: c.textMuted }}>{t(PLACES[i])}{'  '}</Text>{p}
        </Text>
      ))}
    </View>
  )
}

function PickerSheet({ visible, title, options, selected, onChoose, onClose }: {
  visible: boolean
  title: string
  options: Option[]
  selected: string
  onChoose: (value: string) => void
  onClose: () => void
}) {
  const { colors: c } = useTheme()
  const insets = useSafeAreaInsets()
  const t = useT()
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: c.background, paddingTop: Platform.OS === 'android' ? insets.top + spacing.sm : spacing.md }}>
        <View style={[styles.sheetHeader, { borderBottomColor: c.border }]}>
          <Text style={{ color: c.textPrimary, fontSize: typography.sizes.lg, fontWeight: '700', flex: 1 }} accessibilityRole="header">
            {title}
          </Text>
          <Pressable onPress={onClose} accessibilityRole="button" hitSlop={12} style={{ minHeight: 44, justifyContent: 'center' }}>
            <Text style={{ color: c.primary, fontSize: typography.sizes.base, fontWeight: '600' }}>{t('common.cancel')}</Text>
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={{ padding: spacing.md, paddingBottom: insets.bottom + spacing.xl }}>
          {options.length === 0 && (
            <Text style={{ color: c.textMuted, fontSize: typography.sizes.base, paddingVertical: spacing.lg, textAlign: 'center' }}>
              {t('season.optionsEmpty')}
            </Text>
          )}
          {options.map(o => (
            <Pressable
              key={o.value}
              onPress={() => onChoose(o.value)}
              accessibilityRole="button"
              accessibilityState={{ selected: o.value === selected }}
              accessibilityLabel={o.detail ? `${o.label}, ${o.detail}` : o.label}
              style={[styles.option, { borderBottomColor: c.border }]}
            >
              <View style={{ flex: 1 }}>
                <Text style={{ color: c.textPrimary, fontSize: typography.sizes.base }}>{o.label}</Text>
                {o.detail && <Text style={{ color: c.textMuted, fontSize: typography.sizes.sm }}>{o.detail}</Text>}
              </View>
              {o.value === selected && <Text style={{ color: c.primary, fontWeight: '700' }}>✓</Text>}
            </Pressable>
          ))}
        </ScrollView>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  card: { marginBottom: spacing.md, gap: spacing.xs },
  cardLabel: { fontSize: typography.sizes.xs, fontWeight: '700', letterSpacing: 1.5, textTransform: 'uppercase', marginBottom: 4 },
  group: { fontSize: typography.sizes.base, fontWeight: '600', marginTop: spacing.sm },
  slot: { flexDirection: 'row', alignItems: 'center', minHeight: 44, borderWidth: 1, borderRadius: 8, paddingHorizontal: spacing.sm },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.md, paddingBottom: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  option: { flexDirection: 'row', alignItems: 'center', minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth },
})
