import { Alert } from 'react-native'
import { isAxiosError } from 'axios'
import { reportName, type NameKind } from '@/api/names'
import type { useT } from '@/i18n'

/** Asks first, sends the report and says how it went. `onSent` runs once it is in. */
export function confirmReportName(t: ReturnType<typeof useT>, kind: NameKind, id: string, name: string, onSent?: () => void): void {
  const send = async () => {
    try {
      await reportName(kind, id)
      onSent?.()
      Alert.alert(t('reportName.sentTitle'), t('reportName.sentBody'))
    } catch (e) {
      Alert.alert(t('reportName.title'), t(isAxiosError(e) && e.response?.status === 429 ? 'reportName.tooMany' : 'reportName.error'))
    }
  }
  Alert.alert(t('reportName.confirmTitle', { name }), t('reportName.confirmBody'), [
    { text: t('common.cancel'), style: 'cancel' },
    { text: t('reportName.confirm'), style: 'destructive', onPress: () => { void send() } },
  ])
}
