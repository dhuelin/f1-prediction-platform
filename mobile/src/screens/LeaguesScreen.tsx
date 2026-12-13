import React, { useCallback, useState } from 'react'
import {
  Alert, FlatList, KeyboardAvoidingView, Modal,
  Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View, useWindowDimensions,
} from 'react-native'
import { useFocusEffect, useNavigation } from '@react-navigation/native'
import { NativeStackNavigationProp } from '@react-navigation/native-stack'
import ScreenWrapper from '@/components/layout/ScreenWrapper'
import { Badge, Button, Card, Loader, TextInput } from '@/components/ui'
import Icon from '@/components/ui/Icon'
import { useTheme } from '@/hooks/useTheme'
import { createLeague, getMyLeagues, joinLeague } from '@/api/leagues'
import { radius, spacing, typography } from '@/theme/tokens'
import type { League, RuleSet } from '@/api/types'
import { useT, type MessageId } from '@/i18n'
import type { LeagueStackParamList } from '@/navigation/AppNavigator'

type Nav = NativeStackNavigationProp<LeagueStackParamList, 'Leagues'>

/** The rule sets offered when creating a league (#291); the server owns the numbers. */
const RULE_SETS: { id: RuleSet; name: MessageId; summary: MessageId }[] = [
  { id: 'CLASSIC', name: 'leagues.rules.classic', summary: 'leagues.rules.classicSummary' },
  { id: 'CASUAL', name: 'leagues.rules.casual', summary: 'leagues.rules.casualSummary' },
  { id: 'EXPERT', name: 'leagues.rules.expert', summary: 'leagues.rules.expertSummary' },
  { id: 'HIGH_STAKES', name: 'leagues.rules.highStakes', summary: 'leagues.rules.highStakesSummary' },
]

export default function LeaguesScreen() {
  const { colors: c, isDark } = useTheme()
  const t = useT()
  const { height: screenHeight } = useWindowDimensions()
  const navigation = useNavigation<Nav>()
  const [leagues, setLeagues] = useState<League[]>([])
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [showJoin, setShowJoin] = useState(false)
  const [showCreate, setShowCreate] = useState(false)
  const [inviteCode, setInviteCode] = useState('')
  const [newLeagueName, setNewLeagueName] = useState('')
  // Private by default: friends join with the invite code or link.
  const [createPublic, setCreatePublic] = useState(false)
  const [createRules, setCreateRules] = useState<RuleSet>('CLASSIC')
  const [actionLoading, setActionLoading] = useState(false)

  const load = async () => {
    try { setLeagues(await getMyLeagues()); setLoadFailed(false) }
    catch { setLoadFailed(true) }
    finally { setLoading(false) }
  }

  // Reload on focus so a league you just left or created shows up correctly.
  useFocusEffect(useCallback(() => { load() }, []))

  const handleJoin = async () => {
    if (!inviteCode.trim()) { Alert.alert(t('common.error'), t('leagues.joinCodeRequired')); return }
    setActionLoading(true)
    try {
      const league = await joinLeague(inviteCode.trim().toUpperCase())
      setLeagues(prev => [...prev, league])
      setShowJoin(false)
      setInviteCode('')
    } catch (e: any) {
      Alert.alert(t('common.error'), e?.response?.data?.message ?? t('leagues.joinCodeInvalid'))
    } finally { setActionLoading(false) }
  }

  const handleCreate = async () => {
    if (!newLeagueName.trim()) { Alert.alert(t('common.error'), t('leagues.nameRequired')); return }
    setActionLoading(true)
    try {
      const league = await createLeague({
        name: newLeagueName.trim(),
        visibility: createPublic ? 'PUBLIC' : 'PRIVATE',
        rules: createRules,
      })
      setLeagues(prev => [...prev, league])
      setShowCreate(false)
      setNewLeagueName('')
      setCreatePublic(false)
      setCreateRules('CLASSIC')
      // The league page shows the invite code and the share button.
      navigation.navigate('LeagueDetail', { leagueId: league.id, leagueName: league.name })
    } catch (e: any) {
      Alert.alert(t('common.error'), e?.response?.data?.message ?? t('leagues.createError'))
    } finally { setActionLoading(false) }
  }

  if (loading) return <Loader />

  return (
    <ScreenWrapper padded={false}>
      <FlatList
        data={leagues}
        keyExtractor={l => l.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={styles.header}>
            <Text accessibilityRole="header" maxFontSizeMultiplier={1.3} style={[styles.title, { color: c.textPrimary }]}>
              {t('leagues.title')}
            </Text>
            <View style={styles.headerActions}>
              <Button label={t('leagues.joinWithCode')} onPress={() => setShowJoin(true)} variant="outline" style={styles.headerBtn} />
              <Button label={t('leagues.createTitle')} onPress={() => setShowCreate(true)} variant="secondary" style={styles.headerBtn} />
            </View>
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

      {/* Join modal */}
      <Modal visible={showJoin} transparent animationType="slide">
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={[styles.modalSheet, { backgroundColor: c.surface }]}>
            <Text style={[styles.modalTitle, { color: c.textPrimary }]}>{t('leagues.joinTitle')}</Text>
            <TextInput
              label={t('leagues.inviteCode')}
              value={inviteCode}
              onChangeText={setInviteCode}
              autoCapitalize="characters"
              placeholder={t('leagues.inviteCodePlaceholder')}
            />
            <Button label={t('leagues.join')} onPress={handleJoin} loading={actionLoading} fullWidth />
            <Button label={t('common.cancel')} onPress={() => setShowJoin(false)} variant="ghost" fullWidth style={{ marginTop: 8 }} />
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Create modal */}
      <Modal visible={showCreate} transparent animationType="slide">
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <ScrollView
            style={[styles.modalSheetScroll, { backgroundColor: c.surface, maxHeight: screenHeight * 0.9 }]}
            contentContainerStyle={styles.modalSheet}
            keyboardShouldPersistTaps="handled"
          >
            <Text style={[styles.modalTitle, { color: c.textPrimary }]}>{t('leagues.createTitle')}</Text>
            <TextInput
              label={t('leagues.nameLabel')}
              value={newLeagueName}
              onChangeText={setNewLeagueName}
              placeholder={t('leagues.namePlaceholder')}
            />
            <Text style={[styles.ruleLegend, { color: c.textPrimary }]}>{t('leagues.rulesLegend')}</Text>
            <Text style={{ color: c.textSecondary, fontSize: typography.sizes.sm, marginBottom: spacing.sm }}>
              {t('leagues.rulesHint')}
            </Text>
            <View accessibilityRole="radiogroup" accessibilityLabel={t('leagues.rulesLegend')} style={styles.ruleList}>
              {RULE_SETS.map(r => {
                const selected = createRules === r.id
                return (
                  <TouchableOpacity
                    key={r.id}
                    onPress={() => setCreateRules(r.id)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    style={[
                      styles.ruleOption,
                      {
                        borderColor: selected ? c.textPrimary : c.border,
                        borderWidth: selected ? 2 : 1,
                        backgroundColor: selected ? c.surfaceElevated : 'transparent',
                      },
                    ]}
                  >
                    {selected && (
                      <View style={styles.ruleCheck} importantForAccessibility="no" accessibilityElementsHidden>
                        <Icon name="check" color={c.textPrimary} size={18} />
                      </View>
                    )}
                    <Text style={{ color: c.textPrimary, fontWeight: '700' }}>{t(r.name)}</Text>
                    <Text style={{ color: c.textSecondary, fontSize: typography.sizes.sm, marginTop: 2 }}>{t(r.summary)}</Text>
                  </TouchableOpacity>
                )
              })}
            </View>
            <View style={styles.switchRow}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: c.textPrimary, fontSize: typography.sizes.base }}>{t('leagues.publicLabel')}</Text>
                <Text style={{ color: c.textSecondary, fontSize: typography.sizes.sm, marginTop: 2 }}>
                  {createPublic ? t('leagues.publicHint') : t('leagues.privateHint')}
                </Text>
              </View>
              <Switch
                value={createPublic}
                onValueChange={setCreatePublic}
                accessibilityLabel={t('leagues.publicLabel')}
              />
            </View>
            <Button label={t('leagues.createSubmit')} onPress={handleCreate} loading={actionLoading} fullWidth />
            <Button
              label={t('common.cancel')}
              onPress={() => { setShowCreate(false); setCreateRules('CLASSIC') }}
              variant="ghost"
              fullWidth
              style={{ marginTop: 8 }}
            />
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </ScreenWrapper>
  )
}

const styles = StyleSheet.create({
  header: { paddingTop: spacing.sm, paddingBottom: spacing.sm },
  title: { fontFamily: typography.displayBold, fontSize: 34, lineHeight: 38 },
  headerActions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  headerBtn: { flex: 1, paddingHorizontal: spacing.sm },
  sectionLabel: { fontFamily: typography.display, fontSize: 13, letterSpacing: 1.1, textTransform: 'uppercase', marginTop: spacing.lg, paddingHorizontal: 4 },
  list: { paddingHorizontal: spacing.md, paddingBottom: 40 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64,
    paddingHorizontal: spacing.md, paddingVertical: 12, borderLeftWidth: 1, borderRightWidth: 1,
  },
  rowFirst: { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, borderTopWidth: 1 },
  rowLast: { borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg, borderBottomWidth: 1 },
  leagueName: { fontSize: 16, fontWeight: '600' },
  leagueMeta: { fontSize: 13, marginTop: 2 },
  state: { marginTop: spacing.lg, alignItems: 'center', paddingVertical: spacing.lg },
  stateTitle: { fontSize: 16, fontWeight: '600', textAlign: 'center' },
  stateText: { fontSize: 14, textAlign: 'center', marginTop: 4 },
  modalOverlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.6)' },
  modalSheet: { borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: spacing.lg, paddingBottom: 40 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.lg },
  ruleLegend: { fontSize: typography.sizes.base, fontWeight: '600', marginBottom: 2 },
  ruleList: { gap: spacing.sm, marginBottom: spacing.md },
  ruleOption: { borderRadius: 10, paddingVertical: 10, paddingLeft: 12, paddingRight: 36, minHeight: 44 },
  ruleCheck: { position: 'absolute', right: 10, top: 10 },
  modalSheetScroll: { flexGrow: 0, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  modalTitle: { fontFamily: typography.displayBold, fontSize: 26, marginBottom: spacing.md },
})
