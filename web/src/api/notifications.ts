import apiClient from './client'

/** Server-side push preferences (GET/PUT /notifications/preferences). */
export interface NotificationPreferences {
  predictionReminder: boolean
  raceStart: boolean
  resultsPublished: boolean
  scoreAmended: boolean
}

export async function getPreferences(): Promise<NotificationPreferences> {
  const { data } = await apiClient.get<NotificationPreferences>('/notifications/preferences')
  return data
}

export async function updatePreferences(prefs: NotificationPreferences): Promise<NotificationPreferences> {
  const { data } = await apiClient.put<NotificationPreferences>('/notifications/preferences', prefs)
  return data
}
