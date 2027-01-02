import React, { useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { Button, Icon, TextInput } from '@/components/ui'
import { useTheme } from '@/hooks/useTheme'
import { createLeague } from '@/api/leagues'
import { colors as tokens, radius, spacing, typography } from '@/theme/tokens'
import type { RuleSet } from '@/api/types'
import { useT, type MessageId } from '@/i18n'
import { haptics } from '@/lib/haptics'
import type { LeagueStackParamList } from '@/navigation/AppNavigator'

/** The rule sets offered when creating a league (#291); the server owns the numbers. */
const RULE_SETS: { id: RuleSet; name: MessageId; summary: MessageId }[] = [
  { id: 'CLASSIC', name: 'leagues.rules.classic', summary: 'leagues.rules.classicSummary' },
  { id: 'CASUAL', name: 'leagues.rules.casual', summary: 'leagues.rules.casualSummary' },
  { id: 'EXPERT', name: 'leagues.rules.expert', summary: 'leagues.rules.expertSummary' },
  { id: 'HIGH_STAKES', name: 'leagues.rules.highStakes', summary: 'leagues.rules.highStakesSummary' },
]

/** "Create league" as a sheet over the leagues list. */
export default function CreateLeagueScreen() {
  const { colors: c } = useTheme()
  const t = useT()
  const navigation = useNavigation<NativeStackNavigationProp<LeagueStackParamList, 'CreateLeague'>>()
  const [name, setName] = useState('')
  // Private by default: friends join with the invite code or link.
  const [isPublic, setIsPublic] = useState(false)
  const [rules, setRules] = useState<RuleSet>('CLASSIC')
  const [nameError, setNameError] = useState<string | undefined>()
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const create = async () => {
    if (!name.trim()) { setNameError(t('leagues.nameRequired')); haptics.warning(); return }
    setBusy(true)
    setFormError(null)
    try {
      const league = await createLeague({ name: name.trim(), visibility: isPublic ? 'PUBLIC' : 'PRIVATE', rules })
      haptics.success()
      // The league page shows the invite code and the share button.
      navigation.goBack()
      navigation.navigate('LeagueDetail', { leagueId: league.id, leagueName: league.name })
    } catch (e: unknown) {
      const message = (e as { response?: { data?: { message?: unknown } } })?.response?.data?.message
      setFormError(typeof message === 'string' && message ? message : t('leagues.createError'))
      haptics.error()
    } finally {
      setBusy(false)
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.sheet} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <Text accessibilityRole="header" style={[styles.title, { color: c.textPrimary }]}>{t('leagues.createTitle')}</Text>
      <TextInput
        label={t('leagues.nameLabel')}
        value={name}
        onChangeText={v => { setName(v); setNameError(undefined) }}
        placeholder={t('leagues.namePlaceholder')}
        returnKeyType="done"
        error={nameError}
      />
      <Text style={[styles.legend, { color: c.textPrimary }]}>{t('leagues.rulesLegend')}</Text>
      <Text style={[styles.hint, { color: c.textSecondary, marginBottom: spacing.sm }]}>{t('leagues.rulesHint')}</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel={t('leagues.rulesLegend')} style={styles.ruleList}>
        {RULE_SETS.map(r => {
          const selected = rules === r.id
          return (
            <Pressable
              key={r.id}
              onPress={() => { haptics.select(); setRules(r.id) }}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              android_ripple={{ color: c.surface3 }}
              style={({ pressed }) => [
                styles.ruleOption,
                {
                  borderColor: selected ? c.textPrimary : c.border,
                  borderWidth: selected ? 2 : 1,
                  backgroundColor: selected || pressed ? c.surfaceElevated : 'transparent',
                },
              ]}
            >
              {selected && (
                <View style={styles.ruleCheck} importantForAccessibility="no" accessibilityElementsHidden>
                  <Icon name="check" color={c.textPrimary} size={18} />
                </View>
              )}
              <Text style={{ color: c.textPrimary, fontWeight: '700' }}>{t(r.name)}</Text>
              <Text style={[styles.hint, { color: c.textSecondary, marginTop: 2 }]}>{t(r.summary)}</Text>
            </Pressable>
          )
        })}
      </View>
      <View style={styles.switchRow}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: c.textPrimary, fontSize: typography.sizes.base }}>{t('leagues.publicLabel')}</Text>
          <Text style={[styles.hint, { color: c.textSecondary, marginTop: 2 }]}>
            {isPublic ? t('leagues.publicHint') : t('leagues.privateHint')}
          </Text>
        </View>
        <Switch
          value={isPublic}
          onValueChange={setIsPublic}
          accessibilityLabel={t('leagues.publicLabel')}
          trackColor={{ false: c.borderStrong, true: c.textSecondary }}
          thumbColor={c.surface}
          ios_backgroundColor={c.borderStrong}
        />
      </View>
      {formError && (
        <Text accessibilityRole="alert" style={[styles.hint, { color: c.error, marginBottom: spacing.sm }]}>{formError}</Text>
      )}
      <Button label={t('leagues.createSubmit')} onPress={create} loading={busy} fullWidth />
      <Button label={t('common.cancel')} onPress={() => navigation.goBack()} variant="ghost" fullWidth style={{ marginTop: spacing.sm }} />
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  sheet: { padding: spacing.lg, paddingTop: spacing.xl, paddingBottom: spacing['2xl'] },
  title: { fontFamily: typography.displayBold, fontSize: 26, marginBottom: spacing.md },
  legend: { fontSize: typography.sizes.base, fontWeight: '600', marginBottom: 2 },
  hint: { fontSize: typography.sizes.sm },
  ruleList: { gap: spacing.sm, marginBottom: spacing.md },
  ruleOption: { borderRadius: radius.sm + 2, paddingVertical: 10, paddingLeft: 12, paddingRight: 36, minHeight: 44, overflow: 'hidden' },
  ruleCheck: { position: 'absolute', right: 10, top: 10 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.lg },
})
