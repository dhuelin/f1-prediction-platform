import apiClient from './client'
import type { AuthResponse, UserProfile } from './types'

export async function login(email: string, password: string): Promise<AuthResponse> {
  const { data } = await apiClient.post<AuthResponse>('/auth/login', { email, password })
  return data
}

/**
 * Register a new account.
 *
 * The API field is `username`; this previously sent `displayName`, which failed
 * @NotBlank validation on the server — registration from mobile could not succeed.
 */
export async function register(email: string, password: string, username: string): Promise<AuthResponse> {
  const { data } = await apiClient.post<AuthResponse>('/auth/register', { email, password, username })
  return data
}

export async function forgotPassword(email: string): Promise<void> {
  await apiClient.post('/auth/forgot-password', { email })
}

// The OAuth endpoints are /oauth/{provider}/callback and both take { idToken }.
export async function loginWithGoogle(idToken: string): Promise<AuthResponse> {
  const { data } = await apiClient.post<AuthResponse>('/auth/oauth/google/callback', { idToken })
  return data
}

export async function loginWithApple(identityToken: string): Promise<AuthResponse> {
  const { data } = await apiClient.post<AuthResponse>('/auth/oauth/apple/callback', { idToken: identityToken })
  return data
}

/**
 * Notes that an invite link brought this new account (#393); the server ignores it
 * for older ones. Statistics must never get in the way of signing in.
 */
export function reportInvited(): void {
  apiClient.post('/analytics/source', { source: 'invite' }).catch(() => {})
}

export async function getMe(): Promise<UserProfile> {
  const { data } = await apiClient.get<UserProfile>('/auth/me')
  return data
}

/** #177 — change the display name (username). 409 if taken. */
export async function updateProfile(username: string): Promise<UserProfile> {
  const { data } = await apiClient.patch<UserProfile>('/auth/profile', { username })
  return data
}

/**
 * #177 — permanently delete the account and all personal data. With a fresh code
 * from Apple the server also ends the account's Sign in with Apple (#386).
 */
export async function deleteAccount(appleAuthorizationCode?: string): Promise<void> {
  await apiClient.delete('/auth/me', appleAuthorizationCode ? { data: { appleAuthorizationCode } } : undefined)
}
