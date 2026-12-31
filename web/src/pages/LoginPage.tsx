import React, { useState } from 'react'
import { usePageTitle } from '@/lib/usePageTitle'
import { useNavigate, useLocation, Link } from 'react-router-dom'
import { useAuthStore } from '@/store/authStore'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { AuthShell } from '@/components/layout/AuthShell'
import { useT, type MessageId } from '@/i18n'

interface FieldErrors {
  email?: MessageId
  password?: MessageId
}

function validate(email: string, password: string): FieldErrors {
  const errors: FieldErrors = {}
  if (!email) errors.email = 'validation.emailRequired'
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = 'validation.emailInvalid'
  if (!password) errors.password = 'validation.passwordRequired'
  return errors
}

export function LoginPage() {
  const t = useT()
  usePageTitle(t('login.pageTitle'))
  const navigate = useNavigate()
  const location = useLocation()
  const { login, isLoading, error, clearError } = useAuthStore()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})

  // ?next= comes from an expired session (api/client); only same-site paths count.
  const query = new URLSearchParams(location.search)
  const nextParam = query.get('next')
  const safeNext = nextParam && nextParam.startsWith('/') && !nextParam.startsWith('//') ? nextParam : null
  const from =
    (location.state as { from?: { pathname: string } } | null)?.from?.pathname ?? safeNext ?? '/'

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const errors = validate(email, password)
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors)
      return
    }
    setFieldErrors({})
    clearError()
    try {
      await login(email, password)
      navigate(from, {
        replace: true,
        // Lets an invite link join right after sign-in.
        state: { joinAfterAuth: (location.state as { joinAfterAuth?: boolean } | null)?.joinAfterAuth },
      })
    } catch {
      // error is set in store
    }
  }

  return (
    <AuthShell title={t('login.pageTitle')} subtitle={t('login.tagline')}>
          {query.has('deleted') && (
            <div className="mb-4 rounded-xl border border-success/30 bg-success-tint px-4 py-3 text-sm text-success" role="status">
              {t('login.accountDeleted')}
            </div>
          )}
          {query.has('expired') && !error && (
            <div className="mb-4 rounded-xl border border-border bg-surface-raised px-4 py-3 text-sm text-text-secondary" role="status">
              {t('login.sessionExpired')}
            </div>
          )}
          {/* API error banner */}
          {error && (
            <div
              className="mb-4 rounded-xl border border-danger/40 bg-brand-tint px-4 py-3 text-sm text-danger"
              role="alert"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
            <Input
              label={t('login.emailLabel')}
              type="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value)
                setFieldErrors((prev) => ({ ...prev, email: undefined }))
              }}
              error={fieldErrors.email && t(fieldErrors.email)}
              placeholder={t('login.emailPlaceholder')}
              autoComplete="email"
              required
            />
            <Input
              label={t('login.passwordLabel')}
              type="password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value)
                setFieldErrors((prev) => ({ ...prev, password: undefined }))
              }}
              error={fieldErrors.password && t(fieldErrors.password)}
              placeholder={'\u2022'.repeat(8)}
              autoComplete="current-password"
              required
            />

            <div className="flex justify-end">
              <Link
                to="/forgot-password"
                className="inline-flex min-h-11 items-center text-sm font-medium text-text-secondary underline-offset-2 hover:text-text-primary hover:underline"
              >
                {t('login.forgotPassword')}
              </Link>
            </div>

            <Button type="submit" variant="primary" size="lg" loading={isLoading} className="mt-1 w-full">
              {t('login.submit')}
            </Button>
          </form>
        <p className="mt-5 text-center text-sm text-text-secondary">
          {t('login.noAccount')}
          <Link to="/register" state={location.state} className="ml-1 font-semibold text-brand underline underline-offset-2">
            {t('login.createOne')}
          </Link>
        </p>
        {/* Those accounts have no password; the reset link sets the first one (#398). */}
        <p className="mt-2 text-center text-sm text-text-secondary">
          {t('login.appAccount')}
          <Link to="/forgot-password" className="ml-1 inline-block font-semibold text-text-primary underline underline-offset-2">
            {t('login.setPassword')}
          </Link>
        </p>
    </AuthShell>
  )
}

export default LoginPage
