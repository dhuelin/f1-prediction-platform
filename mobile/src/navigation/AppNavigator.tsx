import React from 'react'
import { Platform } from 'react-native'
import { createNativeBottomTabNavigator, type NativeBottomTabIcon } from '@react-navigation/bottom-tabs/unstable'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import type { NavigatorScreenParams } from '@react-navigation/native'
import HomeScreen from '@/screens/HomeScreen'
import LiveRaceScreen from '@/screens/LiveRaceScreen'
import PredictScreen from '@/screens/PredictScreen'
import LeaguesScreen from '@/screens/LeaguesScreen'
import LeagueDetailScreen from '@/screens/LeagueDetailScreen'
import LeagueSettingsScreen from '@/screens/LeagueSettingsScreen'
import LeaguePicksScreen from '@/screens/LeaguePicksScreen'
import JoinLeagueScreen from '@/screens/JoinLeagueScreen'
import CreateLeagueScreen from '@/screens/CreateLeagueScreen'
import ProfileScreen from '@/screens/ProfileScreen'
import { useTheme } from '@/hooks/useTheme'
import { useT } from '@/i18n'
import { useRootScreenOptions, useSheetOptions, useStackScreenOptions } from './theme'

export type AppTabParamList = {
  HomeTab: NavigatorScreenParams<HomeStackParamList> | undefined
  Predict: NavigatorScreenParams<PredictStackParamList> | undefined
  LeaguesTab: NavigatorScreenParams<LeagueStackParamList> | undefined
  Profile: NavigatorScreenParams<ProfileStackParamList> | undefined
}

export type HomeStackParamList = {
  Home: undefined
  LiveRace: {
    raceId: string
    leagueId?: string
    raceNumber?: number
    rankedDriverCodes?: string[]
  }
}

export type PredictStackParamList = {
  PredictHome: undefined
}

export type LeagueStackParamList = {
  Leagues: undefined
  LeagueDetail: { leagueId: string; leagueName: string }
  LeagueSettings: { leagueId: string; leagueName: string }
  LeaguePicks: { leagueId: string; leagueName: string }
  JoinLeague: { code?: string } | undefined
  CreateLeague: undefined
}

export type ProfileStackParamList = {
  ProfileHome: undefined
}

const Tab = createNativeBottomTabNavigator<AppTabParamList>()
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
      <HomeStack.Screen name="LiveRace" component={LiveRaceScreen} options={{ title: t('nav.liveRace') }} />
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
    </ProfileStack.Navigator>
  )
}

// SF Symbols on iOS; on Android the app's own Lucide icons as images (tinted by the bar).
const TAB_ICONS = {
  home: { sf: 'house', sfOn: 'house.fill', image: require('../../assets/tabs/tab-home.png') },
  predict: { sf: 'flag.checkered', sfOn: 'flag.checkered', image: require('../../assets/tabs/tab-flag.png') },
  leagues: { sf: 'trophy', sfOn: 'trophy.fill', image: require('../../assets/tabs/tab-trophy.png') },
  profile: { sf: 'person.crop.circle', sfOn: 'person.crop.circle.fill', image: require('../../assets/tabs/tab-user.png') },
} as const

const tabIcon = (key: keyof typeof TAB_ICONS) => ({ focused }: { focused: boolean }): NativeBottomTabIcon => {
  const icon = TAB_ICONS[key]
  return Platform.OS === 'ios'
    ? { type: 'sfSymbol', name: focused ? icon.sfOn : icon.sf }
    : { type: 'image', source: icon.image }
}

/**
 * The system tab bar: Liquid Glass on iOS 26, the Material 3 navigation bar
 * on Android. Each tab is a native stack with its own header.
 */
export default function AppNavigator() {
  const { colors } = useTheme()
  const t = useT()
  return (
    <Tab.Navigator
      screenOptions={{
        // The active tab is primary text, not red: red is for the main action and Live.
        tabBarActiveTintColor: colors.textPrimary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarActiveIndicatorColor: colors.surface3,
        // iOS keeps the system material (Liquid Glass on iOS 26); Android gets the surface colour.
        tabBarStyle: Platform.OS === 'android' ? { backgroundColor: colors.surface } : undefined,
        tabBarMinimizeBehavior: 'never',
      }}
    >
      <Tab.Screen name="HomeTab" component={HomeStackNavigator} options={{ title: t('nav.home'), tabBarIcon: tabIcon('home') }} />
      <Tab.Screen name="Predict" component={PredictStackNavigator} options={{ title: t('nav.predict'), tabBarIcon: tabIcon('predict') }} />
      <Tab.Screen name="LeaguesTab" component={LeaguesStackNavigator} options={{ title: t('nav.leagues'), tabBarIcon: tabIcon('leagues') }} />
      <Tab.Screen name="Profile" component={ProfileStackNavigator} options={{ title: t('nav.profile'), tabBarIcon: tabIcon('profile') }} />
    </Tab.Navigator>
  )
}
