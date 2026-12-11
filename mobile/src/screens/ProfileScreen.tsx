import React, { useEffect, useState } from 'react'
import { Alert, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { isAxiosError } from 'axios'
import ScreenWrapper from '@/components/layout/ScreenWrapper'
import { Avatar, Card, Loader } from '@/components/ui'
import { useTheme } from '@/hooks/useTheme'
import { useAuthStore } from '@/store/authStore'
import { useThemeStore } from '@/store/themeStore'
import { deleteAccount, getMe, updateProfile } from '@/api/auth'
import apiClient from '@/api/client'
import { spacing, typography } from '@/theme/tokens'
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

export default function ProfileScreen() {
  const { colors: c } = useTheme()
  const { user, clearAuth, setUser } = useAuthStore()
  const [editingName, setEditingName] = useState(false)
  const [nameDraft, setNameDraft] = useState('')
  const [savingName, setSavingName] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const { scheme, toggleScheme } = useThemeStore()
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
      Alert.alert('Display name', 'Use 3 to 50 characters.')
      return
    }
    setSavingName(true)
    try {
      const updated = await updateProfile(name)
      setProfile(updated as User)
      setUser(updated as User)
      setEditingName(false)
    } catch (err) {
      const taken = isAxiosError(err) && err.response?.status === 409
      Alert.alert('Display name', taken ? 'That name is already taken. Try another one.' : 'Couldn’t save your name. Please try again.')
    } finally {
      setSavingName(false)
    }
  }

  const confirmDelete = () => {
    Alert.alert(
      'Delete account?',
      'Your predictions, scores and league memberships are erased immediately. Leagues you run pass to their longest-standing member. This can’t be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete forever',
          style: 'destructive',
          onPress: async () => {
            setDeleting(true)
            try {
              await deleteAccount()
            } catch {
              setDeleting(false)
              Alert.alert('Delete account', 'Couldn’t delete your account. Please try again.')
              return
            }
            // The sign-in screen confirms the deletion once the app is signed out.
            try {
              await clearAuth({ accountDeleted: true })
            } catch {
              // The account is gone server-side; leave the signed-in screens anyway.
              useAuthStore.setState({ user: null, accessToken: null, accountDeleted: true })
            }
          },
        },
      ],
    )
  }

  const handleSignOut = () => {
    Alert.alert('Sign Out', 'Are you sure?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign Out', style: 'destructive', onPress: () => clearAuth() },
    ])
  }

  if (loading) return <Loader />

  return (
    <ScreenWrapper scrollable padded>
      <View style={styles.profileHeader}>
        <Avatar name={profile?.username ?? 'User'} size={72} />
        {editingName ? (
          <View style={styles.nameEditRow}>
            <TextInput
              value={nameDraft}
              onChangeText={setNameDraft}
              autoFocus
              maxLength={50}
              accessibilityLabel="Display name"
              onSubmitEditing={saveName}
              style={[styles.nameInput, { color: c.textPrimary, borderColor: c.border }]}
            />
            <TouchableOpacity onPress={saveName} disabled={savingName} accessibilityRole="button">
              <Text style={[styles.link, { color: c.primary }]}>{savingName ? 'Saving…' : 'Save'}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setEditingName(false)} disabled={savingName} accessibilityRole="button">
              <Text style={[styles.link, { color: c.textMuted }]}>Cancel</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <TouchableOpacity
            onPress={startEditName}
            accessibilityRole="button"
            accessibilityLabel={`Display name, ${profile?.username ?? ''}`}
            accessibilityHint="Edit display name"
          >
            <Text style={[styles.displayName, { color: c.textPrimary }]}>{profile?.username}</Text>
            <Text style={[styles.link, { color: c.primary, textAlign: 'center' }]}>Edit name</Text>
          </TouchableOpacity>
        )}
        <Text style={[styles.email, { color: c.textMuted }]}>{profile?.email}</Text>
      </View>

      <Card style={styles.section}>
        <Text style={[styles.sectionTitle, { color: c.textMuted }]}>APPEARANCE</Text>
        <View style={styles.settingRow}>
          <Text style={[styles.settingLabel, { color: c.textPrimary }]}>Dark Mode</Text>
          <Switch
            value={scheme === 'dark'}
            onValueChange={toggleScheme}
            trackColor={{ false: c.border, true: c.primary }}
            thumbColor="#fff"
          />
        </View>
      </Card>

      <Card style={styles.section}>
        <Text style={[styles.sectionTitle, { color: c.textMuted }]}>NOTIFICATIONS</Text>
        {(
          [
            ['predictionReminder', 'Pre-qualifying reminder'],
            ['raceStart', 'Race start alert'],
            ['resultsPublished', 'Results published'],
            ['scoreAmended', 'Score amended'],
          ] as [keyof NotificationPrefs, string][]
        ).map(([key, label]) => (
          <View key={key} style={styles.settingRow}>
            <Text style={[styles.settingLabel, { color: c.textPrimary }]}>{label}</Text>
            <Switch
              value={notifPrefs[key]}
              onValueChange={() => toggleNotifPref(key)}
              trackColor={{ false: c.border, true: c.primary }}
              thumbColor="#fff"
            />
          </View>
        ))}
      </Card>

      <Card style={styles.section}>
        <Text style={[styles.sectionTitle, { color: c.textMuted }]}>ACCOUNT</Text>
        <TouchableOpacity style={styles.settingRow} onPress={handleSignOut} accessibilityRole="button">
          <Text style={[styles.settingLabel, { color: c.textPrimary }]}>Sign Out</Text>
        </TouchableOpacity>
      </Card>

      <Card style={styles.section}>
        <Text style={[styles.sectionTitle, { color: c.textMuted }]}>DANGER ZONE</Text>
        <TouchableOpacity style={styles.settingRow} onPress={confirmDelete} disabled={deleting} accessibilityRole="button">
          <Text style={[styles.settingLabel, { color: c.error }]}>{deleting ? 'Deleting…' : 'Delete account'}</Text>
        </TouchableOpacity>
      </Card>

      <Text style={[styles.disclaimer, { color: c.textMuted }]}>
        Pitwall Guru is unofficial and is not associated in any way with the Formula 1 companies.
      </Text>
    </ScreenWrapper>
  )
}

const styles = StyleSheet.create({
  profileHeader: { alignItems: 'center', paddingVertical: spacing.xl, gap: 8 },
  displayName: { fontSize: typography.sizes['2xl'], fontWeight: '700' },
  email: { fontSize: typography.sizes.sm },
  section: { marginBottom: spacing.md },
  sectionTitle: { fontSize: typography.sizes.xs, fontWeight: '700', letterSpacing: 1.5, marginBottom: spacing.sm },
  settingRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: spacing.sm, minHeight: 44 },
  settingLabel: { fontSize: typography.sizes.base },
  nameEditRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  nameInput: { minWidth: 160, borderWidth: 1, borderRadius: 8, paddingHorizontal: spacing.sm, paddingVertical: 6, fontSize: typography.sizes.base },
  link: { fontSize: typography.sizes.base, fontWeight: '600', paddingVertical: 6 },
  disclaimer: { fontSize: typography.sizes.xs, textAlign: 'center', marginTop: spacing.md, marginBottom: spacing.xl },
})
