import React from 'react'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import LoginScreen from '@/screens/auth/LoginScreen'
import RegisterScreen from '@/screens/auth/RegisterScreen'
import ForgotPasswordScreen from '@/screens/auth/ForgotPasswordScreen'
import DebugScreen from '@/screens/DebugScreen'
import { useT } from '@/i18n'
import { useStackScreenOptions } from './theme'

export type AuthStackParamList = {
  Login: undefined
  Register: undefined
  ForgotPassword: undefined
  Debug: undefined
}

const Stack = createNativeStackNavigator<AuthStackParamList>()

export default function AuthNavigator() {
  const t = useT()
  return (
    // Sign in has no bar; the screens it opens get the system back button.
    <Stack.Navigator screenOptions={{ ...useStackScreenOptions(), title: '' }}>
      <Stack.Screen name="Login" component={LoginScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Register" component={RegisterScreen} />
      <Stack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />
      <Stack.Screen name="Debug" component={DebugScreen} options={{ title: t('debug.title') }} />
    </Stack.Navigator>
  )
}
