import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingTap } from './pendingTap'

const tap = (identifier: string, date = 1) =>
  ({ notification: { date, request: { identifier } } }) as Parameters<ReturnType<typeof usePendingTap.getState>['keep']>[0]

describe('a tapped notification', () => {
  beforeEach(() => usePendingTap.setState({ tap: null, lastId: null }))

  it('waits until it is taken, once', () => {
    usePendingTap.getState().keep(tap('a'))
    expect(usePendingTap.getState().take()?.notification.request.identifier).toBe('a')
    expect(usePendingTap.getState().take()).toBeNull()
  })

  it('reported twice at a cold start opens one screen', () => {
    usePendingTap.getState().keep(tap('a'))
    usePendingTap.getState().take()
    usePendingTap.getState().keep(tap('a'))
    expect(usePendingTap.getState().tap).toBeNull()
  })

  it('a later one counts, also with the same identifier', () => {
    usePendingTap.getState().keep(tap('a', 1))
    usePendingTap.getState().take()
    usePendingTap.getState().keep(tap('a', 2))
    expect(usePendingTap.getState().take()).not.toBeNull()
  })
})
