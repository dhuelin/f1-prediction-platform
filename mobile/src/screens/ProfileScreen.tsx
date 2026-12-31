import React, { useCallback, useEffect, useState } from 'react'
import { Alert, AppState, Linking, Pressable, StyleSheet, Switch, Text, View } from 'react-native'
import { useFocusEffect, useNavigation } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import type { ProfileStackParamList } from '@/navigation/AppNavigator'
import VersionLine from '@/debug/VersionLine'
import { getPushPermission, registerForPushNotifications } from '@/notifications/push'
import { isAxiosError } from 'axios'
import ScreenWrapper from '@/components/layout/ScreenWrapper'
import { Avatar, Button, Icon, Loader, TextInput } from '@/components/ui'
import { useTheme } from '@/hooks/useTheme'
import { useAuthStore } from '@/store/authStore'
import { useThemeStore, type ThemePreference } from '@/store/themeStore'
import { haptics } from '@/lib/haptics'
import { openPage, PRIVACY_URL, SUPPORT_URL } from '@/lib/links'
import { deleteAccount, getMe, updateProfile } from '@/api/auth'
import apiClient from '@/api/client'
import { appleCodeForDeletion } from '@/lib/appleCode'
import { radius, spacing, typography } from '@/theme/tokens'
import { useT, type MessageId } from '@/i18n'
import type { User } from '@/api/types'

interface NotificationPrefs {
  predictionReminder: boolean
  raceStart: boolean
  resultsPublished: boolean
  scoreAmended: boolean
}

async function getNotificationPrefs(): Promise<NotificationPrefs> {
  const { data } = await apiClient.get<NotificationPrefs>('/notifications/preferences')
  return data
}

/**
 * Replaces all four preferences.
 *
 * UpdatePreferencesRequest declares four primitive booleans, so any field left
 * out of the body deserializes as false. Sending a single changed key therefore
 * switched the other three notifications off.
 */
async function updateNotificationPrefs(prefs: NotificationPrefs): Promise<void> {
  await apiClient.put('/notifications/preferences', prefs)
}

const THEMES: [ThemePreference, MessageId][] = [
  ['system', 'profile.themeSystem'],
  ['light', 'profile.themeLight'],
  ['dark', 'profile.themeDark'],
]

export default function ProfileScreen() {
  const { colors: c, isDark } = useTheme()
  const t = useT()
  const navigation = useNavigation<NativeStackNavigationProp<ProfileStackParamList>>()
  const { user, clearAuth, setUser } = useAuthStore()
  const [editingName, setEditingName] = useState(false)
  const [nameDraft, setNameDraft] = useState('')
  const [savingName, setSavingName] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const { preference, setPreference } = useThemeStore()
  const [profile, setProfile] = useState<User | null>(user)
  const [loading, setLoading] = useState(!user)
  const [notifPrefs, setNotifPrefs] = useState<NotificationPrefs>({
    predictionReminder: true, raceStart: true, resultsPublished: true, scoreAmended: true,
  })

  useEffect(() => {
    const init = async () => {
      if (!user) {
        const me = await getMe().catch(() => null)
        if (me) setProfile(me as User)
      }
      const prefs = await getNotificationPrefs().catch(() => null)
      if (prefs) setNotifPrefs(prefs)
      setLoading(false)
    }
    init()
  }, [user])

  // The phone's own switch for this app: the preferences below only matter once it is on.
  const [osPush, setOsPush] = useState<{ granted: boolean; canAsk: boolean } | null>(null)
  const checkOsPush = useCallback(() => { getPushPermission().then(setOsPush).catch(() => setOsPush(null)) }, [])
  useFocusEffect(checkOsPush)
  useEffect(() => {
    // Back from the Settings app.
    const sub = AppState.addEventListener('change', st => { if (st === 'active') checkOsPush() })
    return () => sub.remove()
  }, [checkOsPush])
  const allowPush = () => {
    if (osPush?.canAsk) void registerForPushNotifications({ ask: true }).finally(checkOsPush)
    else void Linking.openSettings()
  }

  const toggleNotifPref = async (key: keyof NotificationPrefs) => {
    const updated = { ...notifPrefs, [key]: !notifPrefs[key] }
    setNotifPrefs(updated)
    updateNotificationPrefs(updated).catch(() => {
      setNotifPrefs(notifPrefs)
    })
  }

  const startEditName = () => {
    setNameDraft(profile?.username ?? '')
    setEditingName(true)
  }

  const saveName = async () => {
    const name = nameDraft.trim()
    if (name.length < 3 || name.length > 50) {
      Alert.alert(t('profile.nameTitle'), t('profile.nameLength'))
      return
    }
    setSavingName(true)
    try {
      const updated = await updateProfile(name)
      setProfile(updated as User)
      setUser(updated as User)
      setEditingName(false)
    } catch (err) {
      const res = isAxiosError(err) ? err.response : undefined
      Alert.alert(t('profile.nameTitle'),
        res?.status === 409 ? t('profile.nameTaken')
          // The server says why it refuses a name.
          : res?.status === 400 && res.data?.message ? res.data.message : t('profile.nameSaveError'))
    } finally {
      setSavingName(false)
    }
  }

  const erase = async (appleCode?: string) => {
    setDeleting(true)
    try {
      await deleteAccount(appleCode)
    } catch {
      setDeleting(false)
      Alert.alert(t('profile.delete'), t('profile.deleteError'))
      return
    }
    // The sign-in screen confirms the deletion once the app is signed out.
    try {
      await clearAuth({ accountDeleted: true })
    } catch {
      // The account is gone server-side; leave the signed-in screens anyway.
      useAuthStore.setState({ user: null, accessToken: null, accountDeleted: true })
    }
  }

  const deleteForever = async () => {
    setDeleting(true)
    // Asked now: the profile on the phone can be older than the link to Apple.
    const me = await getMe().catch(() => null)
    // Signed out meanwhile, for example because the account is already gone.
    if (!useAuthStore.getState().accessToken) return
    if (!me) {
      setDeleting(false)
      Alert.alert(t('profile.delete'), t('profile.deleteError'))
      return
    }
    if (!me.appleLinked) {
      await erase()
      return
    }
    const code = await appleCodeForDeletion()
    if (code) {
      await erase(code)
      return
    }
    setDeleting(false)
    Alert.alert(t('profile.deleteAppleTitle'), t('profile.deleteAppleBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('profile.deleteConfirm'), style: 'destructive', onPress: () => { void erase() } },
    ])
  }

  const confirmDelete = () => {
    Alert.alert(
      t('profile.deleteTitle'),
      t('profile.deleteBody'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('profile.deleteConfirm'), style: 'destructive', onPress: () => { void deleteForever() } },
      ],
    )
  }

  const handleSignOut = () => {
    Alert.alert(t('profile.signOutTitle'), t('profile.signOutBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('profile.signOut'), style: 'destructive', onPress: () => clearAuth() },
    ])
  }

  if (loading) return <Loader />

  // Grouped rows like the Leagues list: one card, hairlines between rows.
  const groupStyle = [styles.group, { backgroundColor: c.surface, borderColor: isDark ? 'transparent' : c.border }]
  const divider = { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border }

  const switchRow = (label: string, value: boolean, onChange: () => void, first: boolean) => (
    <View key={label} style={[styles.row, !first && divider]}>
      <Text style={[styles.rowLabel, { color: c.textPrimary }]}>{label}</Text>
      <Switch
        value={value}
        onValueChange={onChange}
        accessibilityLabel={label}
        trackColor={{ false: c.borderStrong, true: c.textSecondary }}
        thumbColor={c.surface}
        ios_backgroundColor={c.borderStrong}
      />
    </View>
  )

  const NOTIFICATIONS: [keyof NotificationPrefs, MessageId][] = [
    ['predictionReminder', 'profile.notifyReminder'],
    ['raceStart', 'profile.notifyRaceStart'],
    ['resultsPublished', 'profile.notifyResults'],
    ['scoreAmended', 'profile.notifyAmended'],
  ]

  return (
    <ScreenWrapper scrollable padded header>

      {editingName ? (
        <>
          <View style={[groupStyle, styles.identity]}>
            <Avatar name={profile?.username ?? '?'} size={56} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <TextInput
                value={nameDraft}
                onChangeText={setNameDraft}
                autoFocus
                maxLength={50}
                label={t('profile.nameTitle')}
                onSubmitEditing={saveName}
                returnKeyType="done"
              />
            </View>
          </View>
          <View style={styles.nameActions}>
            <Button label={t('common.cancel')} variant="outline" onPress={() => setEditingName(false)} disabled={savingName} style={styles.flex} />
            <Button label={t('profile.nameSave')} onPress={saveName} loading={savingName} style={styles.flex} />
          </View>
        </>
      ) : (
        // Tap the card to edit the name, like a settings screen's account row.
        <Pressable
          onPress={startEditName}
          accessibilityRole="button"
          android_ripple={{ color: c.surface3 }}
          accessibilityLabel={`${t('profile.nameTitle')}, ${profile?.username ?? ''}`}
          accessibilityHint={t('profile.nameEdit')}
          style={({ pressed }) => [...groupStyle, styles.identity, pressed && { backgroundColor: c.surfaceElevated }]}
        >
          <Avatar name={profile?.username ?? '?'} size={56} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[styles.name, { color: c.textPrimary }]} numberOfLines={1}>{profile?.username}</Text>
            <Text style={[styles.email, { color: c.textMuted }]} numberOfLines={1}>{profile?.email}</Text>
          </View>
          <Text style={[styles.edit, { color: c.textSecondary }]}>{t('profile.edit')}</Text>
        </Pressable>
      )}

      <Text accessibilityRole="header" style={[styles.sectionLabel, { color: c.textMuted }]}>{t('profile.season')}</Text>
      <View style={groupStyle}>
        <Pressable
          onPress={() => navigation.navigate('History')}
          accessibilityRole="button"
          android_ripple={{ color: c.surface3 }}
          style={({ pressed }) => [styles.row, pressed && { backgroundColor: c.surfaceElevated }]}
        >
          <Text style={[styles.rowLabel, { color: c.textPrimary }]}>{t('profile.history')}</Text>
          <Icon name="chevronRight" color={c.textMuted} size={18} />
        </Pressable>
      </View>

      <Text accessibilityRole="header" style={[styles.sectionLabel, { color: c.textMuted }]}>{t('profile.appearance')}</Text>
      <View style={groupStyle}>
        <View style={styles.row}>
          <Text style={[styles.rowLabel, { color: c.textPrimary }]}>{t('profile.theme')}</Text>
          {/* Like the system setting: follow the phone, or always light or dark. */}
          <View accessibilityRole="radiogroup" accessibilityLabel={t('profile.theme')} style={[styles.segments, { backgroundColor: c.surface3 }]}>
            {THEMES.map(([value, label]) => {
              const on = preference === value
              return (
                <Pressable
                  key={value}
                  onPress={() => { if (!on) { haptics.select(); setPreference(value) } }}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  style={[styles.segment, on && { backgroundColor: c.surface, borderColor: c.border }]}
                >
                  <Text maxFontSizeMultiplier={1.4} style={[styles.segmentText, { color: on ? c.textPrimary : c.textSecondary }]}>{t(label)}</Text>
                </Pressable>
              )
            })}
          </View>
        </View>
      </View>

      <Text accessibilityRole="header" style={[styles.sectionLabel, { color: c.textMuted }]}>{t('profile.notifications')}</Text>
      <View style={groupStyle}>
        {osPush && !osPush.granted && (
          <Pressable
            onPress={allowPush}
            accessibilityRole="button"
            accessibilityHint={t('profile.allowNotificationsHint')}
            android_ripple={{ color: c.surface3 }}
            style={({ pressed }) => [styles.row, { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border }, pressed && { backgroundColor: c.surfaceElevated }]}
          >
            <View style={{ flex: 1 }}>
              <Text style={[styles.rowLabel, { color: c.textPrimary, fontWeight: '600' }]}>{t('profile.allowNotifications')}</Text>
              <Text style={{ color: c.textMuted, fontSize: 13, marginTop: 2 }}>{t('profile.allowNotificationsHint')}</Text>
            </View>
          </Pressable>
        )}
        {NOTIFICATIONS.map(([key, label], i) => switchRow(t(label), notifPrefs[key], () => toggleNotifPref(key), i === 0))}
      </View>

      <Text accessibilityRole="header" style={[styles.sectionLabel, { color: c.textMuted }]}>{t('profile.account')}</Text>
      <View style={groupStyle}>
        <Pressable
          onPress={handleSignOut}
          accessibilityRole="button"
          android_ripple={{ color: c.surface3 }}
          style={({ pressed }) => [styles.row, pressed && { backgroundColor: c.surfaceElevated }]}
        >
          <Text style={[styles.rowLabel, { color: c.textPrimary }]}>{t('profile.signOut')}</Text>
        </Pressable>
      </View>

      <Text accessibilityRole="header" style={[styles.sectionLabel, { color: c.textMuted }]}>{t('profile.help')}</Text>
      <View style={groupStyle}>
        {([['profile.support', SUPPORT_URL], ['profile.privacy', PRIVACY_URL]] as const).map(([label, url], i) => (
          <Pressable
            key={url}
            onPress={() => openPage(url)}
            accessibilityRole="link"
            android_ripple={{ color: c.surface3 }}
            style={({ pressed }) => [styles.row, i > 0 && divider, pressed && { backgroundColor: c.surfaceElevated }]}
          >
            <Text style={[styles.rowLabel, { color: c.textPrimary }]}>{t(label)}</Text>
            <Icon name="chevronRight" color={c.textMuted} size={18} />
          </Pressable>
        ))}
      </View>

      {/* Destructive = outline, never a filled red button (redesign rule). */}
      <View style={styles.danger}>
        <Button label={t('profile.delete')} variant="danger" onPress={confirmDelete} loading={deleting} fullWidth />
        <Text style={[styles.hint, { color: c.textMuted }]}>{t('profile.deleteHint')}</Text>
      </View>

      <Text style={[styles.disclaimer, { color: c.textMuted }]}>{t('common.disclaimer')}</Text>
      <VersionLine onOpen={() => navigation.navigate('Debug')} />
    </ScreenWrapper>
  )
}

const styles = StyleSheet.create({
  group: { borderRadius: radius.lg, borderWidth: 1, overflow: 'hidden' },
  identity: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md },
  name: { fontFamily: typography.displayBold, fontSize: 24, lineHeight: 28 },
  email: { fontSize: 13, marginTop: 2 },
  nameActions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
  flex: { flex: 1 },
  edit: { fontSize: 15, fontWeight: '600', paddingLeft: spacing.sm },
  sectionLabel: { fontFamily: typography.display, fontSize: 13, letterSpacing: 1.1, textTransform: 'uppercase', marginTop: spacing.lg, marginBottom: spacing.sm, paddingHorizontal: 4 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 52, paddingHorizontal: spacing.md, paddingVertical: 10 },
  rowLabel: { fontSize: 16, flexShrink: 1, paddingRight: spacing.sm },
  segments: { flexDirection: 'row', borderRadius: radius.sm, padding: 2 },
  segment: { minHeight: 44, minWidth: 56, paddingHorizontal: 10, borderRadius: radius.sm - 2, borderWidth: 1, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  segmentText: { fontSize: 14, fontWeight: '600' },
  danger: { marginTop: spacing.xl, gap: spacing.sm },
  hint: { fontSize: 13, textAlign: 'center' },
  disclaimer: { fontSize: typography.sizes.xs, lineHeight: 16, textAlign: 'center', marginTop: spacing.xl },
})
