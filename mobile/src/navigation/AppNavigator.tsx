import React from 'react'
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import HomeScreen from '@/screens/HomeScreen'
import LiveRaceScreen from '@/screens/LiveRaceScreen'
import PredictScreen from '@/screens/PredictScreen'
import LeaguesScreen from '@/screens/LeaguesScreen'
import LeagueDetailScreen from '@/screens/LeagueDetailScreen'
import LeagueSettingsScreen from '@/screens/LeagueSettingsScreen'
import LeaguePicksScreen from '@/screens/LeaguePicksScreen'
import ProfileScreen from '@/screens/ProfileScreen'
import Icon, { type IconName } from '@/components/ui/Icon'
import { useTheme } from '@/hooks/useTheme'
import { useT } from '@/i18n'

export type AppTabParamList = {
  HomeTab: undefined
  Predict: undefined
  LeaguesTab: undefined
  Profile: undefined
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

export type LeagueStackParamList = {
  Leagues: undefined
  LeagueDetail: { leagueId: string; leagueName: string }
  LeagueSettings: { leagueId: string; leagueName: string }
  LeaguePicks: { leagueId: string; leagueName: string }
}

const Tab = createBottomTabNavigator<AppTabParamList>()
const HomeStack = createNativeStackNavigator<HomeStackParamList>()
const LeagueStack = createNativeStackNavigator<LeagueStackParamList>()

function HomeStackNavigator() {
  const { colors } = useTheme()
  const t = useT()
  return (
    <HomeStack.Navigator screenOptions={{ headerShown: false }}>
      <HomeStack.Screen name="Home" component={HomeScreen} />
      <HomeStack.Screen
        name="LiveRace"
        component={LiveRaceScreen}
        options={{ headerShown: true, title: t('nav.liveRace'), headerStyle: { backgroundColor: colors.surface }, headerTintColor: colors.textPrimary }}
      />
    </HomeStack.Navigator>
  )
}

function LeaguesStackNavigator() {
  return (
    <LeagueStack.Navigator screenOptions={{ headerShown: false }}>
      <LeagueStack.Screen name="Leagues" component={LeaguesScreen} />
      <LeagueStack.Screen name="LeagueDetail" component={LeagueDetailScreen} />
      <LeagueStack.Screen name="LeagueSettings" component={LeagueSettingsScreen} />
      <LeagueStack.Screen name="LeaguePicks" component={LeaguePicksScreen} />
    </LeagueStack.Navigator>
  )
}

const tabIcon = (name: IconName) =>
  ({ color, size }: { color: string; size: number }) => <Icon name={name} color={color} size={size} />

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
      <Tab.Screen name="HomeTab" component={HomeStackNavigator} options={{ tabBarLabel: t('nav.home'), tabBarIcon: tabIcon('home') }} />
      <Tab.Screen name="Predict" component={PredictScreen} options={{ tabBarLabel: t('nav.predict'), tabBarIcon: tabIcon('flag') }} />
      <Tab.Screen name="LeaguesTab" component={LeaguesStackNavigator} options={{ tabBarLabel: t('nav.leagues'), tabBarIcon: tabIcon('trophy') }} />
      <Tab.Screen name="Profile" component={ProfileScreen} options={{ tabBarLabel: t('nav.profile'), tabBarIcon: tabIcon('user') }} />
    </Tab.Navigator>
  )
}
