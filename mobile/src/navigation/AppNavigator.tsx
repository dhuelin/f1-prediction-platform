import React from 'react'
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import type { NavigatorScreenParams } from '@react-navigation/native'
import HomeScreen from '@/screens/HomeScreen'
import LiveRaceScreen from '@/screens/LiveRaceScreen'
import PredictScreen from '@/screens/PredictScreen'
import LeaguesScreen from '@/screens/LeaguesScreen'
import LeagueDetailScreen from '@/screens/LeagueDetailScreen'
import LeagueSettingsScreen from '@/screens/LeagueSettingsScreen'
import LeaguePicksScreen from '@/screens/LeaguePicksScreen'
import LeagueMembersScreen from '@/screens/LeagueMembersScreen'
import BrowseLeaguesScreen from '@/screens/BrowseLeaguesScreen'
import ReportNameScreen from '@/screens/ReportNameScreen'
import JoinLeagueScreen from '@/screens/JoinLeagueScreen'
import CreateLeagueScreen from '@/screens/CreateLeagueScreen'
import ProfileScreen from '@/screens/ProfileScreen'
import DebugScreen from '@/screens/DebugScreen'
import HistoryScreen from '@/screens/HistoryScreen'
import { useTheme } from '@/hooks/useTheme'
import Icon, { type IconName } from '@/components/ui/Icon'
import { useT } from '@/i18n'
import { LIVE_SCREEN } from '@/lib/features'
import { useRootScreenOptions, useSheetOptions, useStackScreenOptions } from './theme'

export type AppTabParamList = {
  HomeTab: NavigatorScreenParams<HomeStackParamList> | undefined
  Predict: NavigatorScreenParams<PredictStackParamList> | undefined
  LeaguesTab: NavigatorScreenParams<LeagueStackParamList> | undefined
  Profile: NavigatorScreenParams<ProfileStackParamList> | undefined
}

export type HomeStackParamList = {
  /** `section` scrolls to that card; `at` makes a second request a new one. */
  Home: { section?: 'seasonPicks'; at?: number } | undefined
  LiveRace: {
    raceId: string
    leagueId?: string
    raceNumber?: number
    rankedDriverCodes?: string[]
  }
  /** With a race id, opens on that round. */
  History: { raceId?: string } | undefined
}

export type PredictStackParamList = {
  /** From Home or a reminder: the session and race to open, and when that was asked. */
  PredictHome: { session?: 'RACE' | 'SPRINT'; raceId?: string; at?: number } | undefined
}

export type LeagueStackParamList = {
  Leagues: undefined
  LeagueDetail: { leagueId: string; leagueName: string }
  LeagueSettings: { leagueId: string; leagueName: string }
  /** `raceId`: open on this race; `at` tells two visits to it apart. */
  LeaguePicks: { leagueId: string; leagueName: string; raceId?: string; at?: number }
  LeagueMembers: { leagueId: string; leagueName: string }
  BrowseLeagues: undefined
  ReportName: { leagueId: string; leagueName: string; global: boolean }
  JoinLeague: { code?: string } | undefined
  CreateLeague: undefined
}

export type ProfileStackParamList = {
  ProfileHome: undefined
  History: { raceId?: string } | undefined
  Debug: undefined
}

// The JS tab bar: the native one (bottom-tabs/unstable, react-native-screens
// 4.31) crashes at launch on iOS 27 inside UIKit's setTabs (#342).
const Tab = createBottomTabNavigator<AppTabParamList>()
const HomeStack = createNativeStackNavigator<HomeStackParamList>()
const PredictStack = createNativeStackNavigator<PredictStackParamList>()
const LeagueStack = createNativeStackNavigator<LeagueStackParamList>()
const ProfileStack = createNativeStackNavigator<ProfileStackParamList>()

function HomeStackNavigator() {
  const t = useT()
  return (
    <HomeStack.Navigator screenOptions={useStackScreenOptions()}>
      {/* Home opens with the brand hero, so it has no bar of its own. */}
      <HomeStack.Screen name="Home" component={HomeScreen} options={{ headerShown: false, title: t('nav.home') }} />
      {LIVE_SCREEN && <HomeStack.Screen name="LiveRace" component={LiveRaceScreen} options={{ title: t('nav.liveRace') }} />}
      <HomeStack.Screen name="History" component={HistoryScreen} options={{ title: t('history.title') }} />
    </HomeStack.Navigator>
  )
}

function PredictStackNavigator() {
  const t = useT()
  const root = useRootScreenOptions()
  return (
    <PredictStack.Navigator screenOptions={useStackScreenOptions()}>
      {/* The screen sets the race's country as its title once it has loaded. */}
      <PredictStack.Screen name="PredictHome" component={PredictScreen} options={{ ...root, title: t('nav.predict') }} />
    </PredictStack.Navigator>
  )
}

function LeaguesStackNavigator() {
  const t = useT()
  const root = useRootScreenOptions()
  const sheet = useSheetOptions()
  return (
    <LeagueStack.Navigator screenOptions={useStackScreenOptions()}>
      <LeagueStack.Screen name="Leagues" component={LeaguesScreen} options={{ ...root, title: t('nav.leagues') }} />
      <LeagueStack.Screen name="LeagueDetail" component={LeagueDetailScreen} options={({ route }) => ({ title: route.params.leagueName ?? '' })} />
      <LeagueStack.Screen name="LeagueSettings" component={LeagueSettingsScreen} options={{ title: t('rules.title') }} />
      <LeagueStack.Screen name="LeaguePicks" component={LeaguePicksScreen} options={{ title: t('league.everyonesPicks') }} />
      <LeagueStack.Screen name="LeagueMembers" component={LeagueMembersScreen} options={{ title: t('league.membersTitle') }} />
      <LeagueStack.Screen name="BrowseLeagues" component={BrowseLeaguesScreen} options={{ title: t('leagues.browse') }} />
      <LeagueStack.Screen name="ReportName" component={ReportNameScreen} options={{ title: t('reportName.title') }} />
      <LeagueStack.Screen name="JoinLeague" component={JoinLeagueScreen} options={{ ...sheet, title: t('leagues.joinTitle') }} />
      <LeagueStack.Screen name="CreateLeague" component={CreateLeagueScreen} options={{ ...sheet, sheetAllowedDetents: [0.92], title: t('leagues.createTitle') }} />
    </LeagueStack.Navigator>
  )
}

function ProfileStackNavigator() {
  const t = useT()
  const root = useRootScreenOptions()
  return (
    <ProfileStack.Navigator screenOptions={useStackScreenOptions()}>
      <ProfileStack.Screen name="ProfileHome" component={ProfileScreen} options={{ ...root, title: t('profile.title') }} />
      <ProfileStack.Screen name="History" component={HistoryScreen} options={{ title: t('history.title') }} />
      <ProfileStack.Screen name="Debug" component={DebugScreen} options={{ title: t('debug.title') }} />
    </ProfileStack.Navigator>
  )
}

const tabIcon = (name: IconName) =>
  ({ color, size }: { color: string; size: number }) => <Icon name={name} color={color} size={size} />

/** The bottom tab bar; each tab is a native stack with its own header. */
export default function AppNavigator() {
  const { colors } = useTheme()
  const t = useT()
  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
        // The active tab is primary text, not red: red is for the main action and Live.
        tabBarActiveTintColor: colors.textPrimary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
      }}
    >
      <Tab.Screen name="HomeTab" component={HomeStackNavigator} options={{ title: t('nav.home'), tabBarIcon: tabIcon('home') }} />
      <Tab.Screen name="Predict" component={PredictStackNavigator} options={{ title: t('nav.predict'), tabBarIcon: tabIcon('flag') }} />
      <Tab.Screen name="LeaguesTab" component={LeaguesStackNavigator} options={{ title: t('nav.leagues'), tabBarIcon: tabIcon('trophy') }} />
      <Tab.Screen name="Profile" component={ProfileStackNavigator} options={{ title: t('nav.profile'), tabBarIcon: tabIcon('user') }} />
    </Tab.Navigator>
  )
}
