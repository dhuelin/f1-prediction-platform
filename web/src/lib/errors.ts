import { isAxiosError } from 'axios'

/** HTTP status of a failed API call, or undefined for network errors and non-HTTP errors. */
export function httpStatus(err: unknown): number | undefined {
  return isAxiosError(err) ? err.response?.status : undefined
}

/**
 * Turn any API error into a sentence a user can act on. Never shows
 * "Request failed with status code …". Pass overrides for statuses whose
 * meaning depends on the call, e.g. { 401: 'Email or password is incorrect.' }.
 */
export function errorMessage(err: unknown, overrides: Record<number, string> = {}): string {
  if (isAxiosError(err)) {
    const status = err.response?.status
    if (status !== undefined && overrides[status]) return overrides[status]
    if (!err.response) {
      return err.code === 'ECONNABORTED'
        ? 'The server took too long to answer. Please try again.'
        : 'Can’t reach Pitwall Guru. Check your connection and try again.'
    }
    // Only a custom `message` is user-facing; Spring's default `error` field is
    // just the reason phrase ("Bad Request"), which tells the user nothing.
    const serverMessage = (err.response.data as { message?: unknown } | undefined)
    if (status === 400 || status === 409 || status === 422) {
      const msg = serverMessage?.message
      if (typeof msg === 'string' && msg.length > 0 && msg.length < 200) return msg
      return 'Please check your input and try again.'
    }
    if (status === 401) return 'Your session has expired. Please sign in again.'
    if (status === 403) return 'You don’t have access to this.'
    if (status === 404) return 'We couldn’t find that.'
    if (status === 429) return 'Too many attempts. Please wait a moment and try again.'
    if (status !== undefined && status >= 500) return 'Something went wrong on our side. Please try again.'
  }
  return 'Something went wrong. Please try again.'
}
