import React, { useCallback, useState } from 'react'
import {
  Alert, FlatList, KeyboardAvoidingView, Modal,
  Platform, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View, useWindowDimensions,
} from 'react-native'
import { useFocusEffect, useNavigation } from '@react-navigation/native'
import { NativeStackNavigationProp } from '@react-navigation/native-stack'
import ScreenWrapper from '@/components/layout/ScreenWrapper'
import { Badge, Button, Card, Loader, TextInput } from '@/components/ui'
import Icon from '@/components/ui/Icon'
import { useTheme } from '@/hooks/useTheme'
import { createLeague, getMyLeagues, joinLeague } from '@/api/leagues'
import { spacing, typography } from '@/theme/tokens'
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
  const { colors: c } = useTheme()
  const t = useT()
  const { height: screenHeight } = useWindowDimensions()
  const navigation = useNavigation<Nav>()
  const [leagues, setLeagues] = useState<League[]>([])
  const [loading, setLoading] = useState(true)
  const [showJoin, setShowJoin] = useState(false)
  const [showCreate, setShowCreate] = useState(false)
  const [inviteCode, setInviteCode] = useState('')
  const [newLeagueName, setNewLeagueName] = useState('')
  // Private by default: friends join with the invite code or link.
  const [createPublic, setCreatePublic] = useState(false)
  const [createRules, setCreateRules] = useState<RuleSet>('CLASSIC')
  const [actionLoading, setActionLoading] = useState(false)

  const load = async () => {
    try { setLeagues(await getMyLeagues()) }
    catch { /* ignore */ }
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
    <ScreenWrapper>
      {/* Header — no extra paddingTop; ScreenWrapper's SafeAreaView handles the inset */}
      <View style={[styles.header, { backgroundColor: c.surface, borderBottomColor: c.border }]}>
        <Text style={[styles.title, { color: c.textPrimary }]}>{t('leagues.myLeagues')}</Text>
        <View style={styles.headerActions}>
          <TouchableOpacity
            onPress={() => setShowJoin(true)}
            style={[styles.iconBtn, { backgroundColor: c.surfaceElevated }]}
            accessibilityLabel={t('leagues.joinA11y')}
            accessibilityRole="button"
          >
            <Text style={{ color: c.textPrimary, fontSize: 18, lineHeight: 22 }}>+</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setShowCreate(true)}
            style={[styles.iconBtn, { backgroundColor: c.surfaceElevated }]}
            accessibilityLabel={t('leagues.createA11y')}
            accessibilityRole="button"
          >
            <Text style={{ color: c.textPrimary, fontSize: 13, fontWeight: '700', lineHeight: 16 }}>{t('leagues.new')}</Text>
          </TouchableOpacity>
        </View>
      </View>

      <FlatList
        data={leagues}
        keyExtractor={l => l.id}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => (
          <TouchableOpacity onPress={() => navigation.navigate('LeagueDetail', { leagueId: item.id, leagueName: item.name })}>
            <Card style={styles.leagueCard}>
              <Text style={[styles.leagueName, { color: c.textPrimary }]}>{item.name}</Text>
              {item.founding && <View style={{ marginBottom: 4 }}><Badge label={t('leagues.founding')} variant="primary" /></View>}
              <Text style={[styles.leagueMeta, { color: c.textMuted }]}>{item.inviteCode
                  ? t('leagues.membersCode', { count: item.memberCount, code: item.inviteCode })
                  : t('leagues.members', { count: item.memberCount })}</Text>
            </Card>
          </TouchableOpacity>
        )}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={[styles.emptyText, { color: c.textMuted }]}>{t('leagues.empty')}</Text>
            <Button label={t('leagues.joinALeague')} onPress={() => setShowJoin(true)} variant="outline" />
            <Button label={t('leagues.createALeague')} onPress={() => setShowCreate(true)} style={{ marginTop: 8 }} />
          </View>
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
            <Text style={[styles.sectionLabel, { color: c.textPrimary }]}>{t('leagues.rulesLegend')}</Text>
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
                        borderColor: selected ? c.primary : c.border,
                        borderWidth: selected ? 2 : 1,
                        backgroundColor: selected ? c.surfaceElevated : 'transparent',
                      },
                    ]}
                  >
                    {selected && (
                      <View style={styles.ruleCheck} importantForAccessibility="no" accessibilityElementsHidden>
                        <Icon name="check" color={c.primary} size={18} />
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
  // No paddingTop here — ScreenWrapper's SafeAreaView handles the status bar inset
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: spacing.md, borderBottomWidth: 1 },
  title: { fontSize: typography.sizes['2xl'], fontWeight: '700' },
  headerActions: { flexDirection: 'row', gap: 8 },
  // 44×44 minimum touch target
  iconBtn: { width: 44, height: 44, borderRadius: 22, justifyContent: 'center', alignItems: 'center' },
  list: { padding: spacing.md, gap: spacing.sm },
  leagueCard: {},
  leagueName: { fontSize: typography.sizes.lg, fontWeight: '700', marginBottom: 4 },
  leagueMeta: { fontSize: typography.sizes.sm },
  empty: { flex: 1, alignItems: 'center', paddingTop: 60, gap: 12, paddingHorizontal: spacing.lg },
  emptyText: { fontSize: typography.sizes.base, marginBottom: spacing.sm },
  modalOverlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.6)' },
  modalSheet: { borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: spacing.lg, paddingBottom: 40 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.lg },
  sectionLabel: { fontSize: typography.sizes.base, fontWeight: '600', marginBottom: 2 },
  ruleList: { gap: spacing.sm, marginBottom: spacing.md },
  ruleOption: { borderRadius: 10, paddingVertical: 10, paddingLeft: 12, paddingRight: 36, minHeight: 44 },
  ruleCheck: { position: 'absolute', right: 10, top: 10 },
  modalSheetScroll: { flexGrow: 0, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  modalTitle: { fontSize: typography.sizes.xl, fontWeight: '700', marginBottom: spacing.md },
})
