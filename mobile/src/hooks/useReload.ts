import { useCallback } from 'react'
import { AppState, type AppStateStatus } from 'react-native'
import { useFocusEffect } from '@react-navigation/native'

/**
 * Calls `reload` when the screen is shown, and when the app comes back from the
 * background with the screen in front: phones keep an app in memory for days (#384).
 * iOS also reports 'inactive' for a pulled-down notification centre; that is no reason.
 */
export function useReload(reload: () => void): void {
  useFocusEffect(useCallback(() => {
    reload()
    let away = false
    const sub = AppState.addEventListener('change', (state: AppStateStatus) => {
      if (state === 'background') away = true
      else if (state === 'active' && away) { away = false; reload() }
    })
    return () => sub.remove()
  }, [reload]))
}
