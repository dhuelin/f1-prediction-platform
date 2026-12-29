import { beforeEach, describe, expect, it, vi } from 'vitest'

const phone = vi.hoisted(() => ({ OS: 'ios', signInAsync: vi.fn() }))
vi.mock('react-native', () => ({ Platform: { get OS() { return phone.OS } } }))
vi.mock('expo-apple-authentication', () => ({ signInAsync: phone.signInAsync }))

import { appleCodeForDeletion, isAppleCancel } from './appleCode'

describe('appleCodeForDeletion', () => {
  beforeEach(() => {
    phone.OS = 'ios'
    phone.signInAsync.mockReset()
  })

  it('gives the code', async () => {
    phone.signInAsync.mockResolvedValue({ authorizationCode: 'c0de' })
    expect(await appleCodeForDeletion()).toBe('c0de')
  })

  it.each(['ERR_REQUEST_CANCELED', 'ERR_REQUEST_FAILED'])('gives nothing after %s', async (code) => {
    phone.signInAsync.mockRejectedValue({ code })
    expect(await appleCodeForDeletion()).toBeNull()
  })

  it('gives nothing when Apple sends no code', async () => {
    phone.signInAsync.mockResolvedValue({ authorizationCode: null })
    expect(await appleCodeForDeletion()).toBeNull()
  })

  it('does not ask on Android', async () => {
    phone.OS = 'android'
    expect(await appleCodeForDeletion()).toBeNull()
    expect(phone.signInAsync).not.toHaveBeenCalled()
  })
})

describe('isAppleCancel', () => {
  it('knows a closed sheet from an error', () => {
    expect(isAppleCancel({ code: 'ERR_REQUEST_CANCELED' })).toBe(true)
    expect(isAppleCancel({ code: 'ERR_REQUEST_FAILED' })).toBe(false)
    expect(isAppleCancel(null)).toBe(false)
  })
})
