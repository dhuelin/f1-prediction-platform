import { describe, expect, it } from 'vitest'
import { notificationData } from './data'

type Response = Parameters<typeof notificationData>[0]
const response = (data: unknown, trigger: unknown) =>
  ({ notification: { date: 1, request: { identifier: 'a', content: { data }, trigger } } }) as unknown as Response

describe('the data of a tapped push', () => {
  const sent = { type: 'PREDICTION_REMINDER', raceId: '2027-01', sessionType: 'SPRINT' }

  it('comes from the APNs payload on iPhone', () => {
    const apns = { aps: { alert: { title: 'Picks lock soon' } }, ...sent }
    expect(notificationData(response(null, { type: 'push', payload: apns }))).toMatchObject(sent)
    expect(notificationData(response({}, { type: 'push', payload: apns }))).toMatchObject(sent)
  })

  it('comes from the content on Android', () => {
    expect(notificationData(response(sent, { type: 'push', remoteMessage: {} }))).toEqual(sent)
  })

  it('is empty for a notification without any', () => {
    expect(notificationData(response(null, null))).toBeNull()
  })
})
