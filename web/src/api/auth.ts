import apiClient, { ACCESS_TOKEN_KEY, REFRESH_TOKEN_KEY } from './client'
import { reportSignUpSource } from '@/lib/signUpSource'
import type { AuthResponse, RefreshTokenResponse, User } from './types'

/** Shape returned by GET /auth/me */
interface ProfileResponse {
  id: string
  email: string
  username: string
  emailVerified: boolean
  canConfirmEmail?: boolean
  appleLinked?: boolean
  createdAt: string
}

/** Whether to offer the confirmation email again: the address isn't confirmed and the server can send mail. */
export async function canConfirmEmail(): Promise<boolean> {
  const { data } = await apiClient.get<ProfileResponse>('/auth/me')
  return data.canConfirmEmail === true
}

/** Whether the account also signs in with Apple, which the web can't end at Apple's side (#386). */
export async function isAppleLinked(): Promise<boolean> {
  const { data } = await apiClient.get<ProfileResponse>('/auth/me')
  return data.appleLinked === true
}

/** The address goes in the body, so it is in no server log. */
export async function resendConfirmation(email: string): Promise<void> {
  await apiClient.post('/auth/resend-verification', new URLSearchParams({ email }), {
    // The client's default is JSON, which the server would not read as a form.
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  })
}

async function fetchProfile(): Promise<User> {
  const { data } = await apiClient.get<ProfileResponse>('/auth/me')
  return {
    id: data.id,
    email: data.email,
    displayName: data.username,
  }
}

export async function login(email: string, password: string): Promise<AuthResponse> {
  const { data } = await apiClient.post<{ accessToken: string; refreshToken: string; expiresIn: number }>(
    '/auth/login',
    { email, password },
  )
  localStorage.setItem(ACCESS_TOKEN_KEY, data.accessToken)
  localStorage.setItem(REFRESH_TOKEN_KEY, data.refreshToken)
  const user = await fetchProfile()
  return { ...data, user }
}

export async function register(
  email: string,
  password: string,
  displayName: string,
): Promise<AuthResponse> {
  const { data } = await apiClient.post<{ accessToken: string; refreshToken: string; expiresIn: number }>(
    '/auth/register',
    { email, password, username: displayName },
  )
  localStorage.setItem(ACCESS_TOKEN_KEY, data.accessToken)
  localStorage.setItem(REFRESH_TOKEN_KEY, data.refreshToken)
  reportSignUpSource()
  const user = await fetchProfile()
  return { ...data, user }
}

export async function logout(): Promise<void> {
  try {
    await apiClient.post('/auth/logout', { refreshToken: localStorage.getItem(REFRESH_TOKEN_KEY) })
  } finally {
    localStorage.removeItem(ACCESS_TOKEN_KEY)
    localStorage.removeItem(REFRESH_TOKEN_KEY)
  }
}

export async function refreshToken(): Promise<RefreshTokenResponse> {
  const token = localStorage.getItem(REFRESH_TOKEN_KEY)
  const { data } = await apiClient.post<RefreshTokenResponse>('/auth/refresh', {
    refreshToken: token,
  })
  localStorage.setItem(ACCESS_TOKEN_KEY, data.accessToken)
  localStorage.setItem(REFRESH_TOKEN_KEY, data.refreshToken)
  return data
}

export { fetchProfile }

/** #177 — change the display name (stored server-side as username). */
export async function updateProfile(displayName: string): Promise<User> {
  const { data } = await apiClient.patch<ProfileResponse>('/auth/profile', { username: displayName })
  return { id: data.id, email: data.email, displayName: data.username }
}

/** #177 — permanently delete the account and all personal data. */
export async function deleteAccount(): Promise<void> {
  await apiClient.delete('/auth/me')
  localStorage.removeItem(ACCESS_TOKEN_KEY)
  localStorage.removeItem(REFRESH_TOKEN_KEY)
}

/** Always succeeds for a well-formed email, whether or not an account exists. */
export async function forgotPassword(email: string): Promise<void> {
  await apiClient.post('/auth/forgot-password', { email })
}

export async function resetPassword(token: string, newPassword: string): Promise<void> {
  await apiClient.post('/auth/reset-password', { token, newPassword })
}

export async function verifyEmail(token: string): Promise<void> {
  await apiClient.get('/auth/verify-email', { params: { token } })
}
