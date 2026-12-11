import React, { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Button, LinkButton } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { AuthShell } from '@/components/layout/AuthShell'
import * as authApi from '@/api/auth'
import { errorMessage } from '@/lib/errors'
import { usePageTitle } from '@/lib/usePageTitle'
import { cn } from '@/lib/utils'
import { useT, type MessageId } from '@/i18n'

/** The auth shell plus the way back to Sign in that every recovery page needs. */
function Shell({ title, hideBack = false, children }: { title: string; hideBack?: boolean; children: React.ReactNode }) {
  const t = useT()
  usePageTitle(title)
  return (
    <AuthShell title={title}>
      {children}
      {!hideBack && <p className="mt-5 text-center text-sm">
        <Link
          to="/login"
          className="inline-flex min-h-11 items-center font-medium text-text-secondary underline-offset-2 hover:text-text-primary hover:underline"
        >
          {t('recovery.backToSignIn')}
        </Link>
      </p>}
    </AuthShell>
  )
}

function Banner({ kind, inForm = false, children }: { kind: 'error' | 'success'; inForm?: boolean; children: React.ReactNode }) {
  // A success banner replaces the form that had focus: move focus to it so
  // keyboard and screen reader users land on the result.
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { if (kind === 'success') ref.current?.focus() }, [kind])
  return (
    <div
      ref={ref}
      tabIndex={kind === 'success' ? -1 : undefined}
      role={kind === 'error' ? 'alert' : 'status'}
      className={cn(
        !inForm && 'mb-4',
        'rounded-xl border px-4 py-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-border-strong',
        kind === 'error' ? 'border-danger/40 bg-brand-tint text-danger' : 'border-success/30 bg-success-tint text-success',
      )}
    >
      {children}
    </div>
  )
}

// ---------------------------------------------------------------------------
// /forgot-password
// ---------------------------------------------------------------------------
export function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const t = useT()
  const [fieldError, setFieldError] = useState<MessageId | undefined>()
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setFieldError('validation.emailInvalid')
      return
    }
    setLoading(true)
    setError(null)
    try {
      await authApi.forgotPassword(email.trim())
      setSent(true)
    } catch (err: unknown) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <Shell title={t('recovery.forgotTitle')}>
      {sent ? (
        <Banner kind="success">
          {t('recovery.sent', { email })}
        </Banner>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
          {error && <Banner kind="error" inForm>{error}</Banner>}
          <p className="text-sm text-text-secondary">
            {t('recovery.forgotIntro')}
          </p>
          <Input
            label={t('login.emailLabel')}
            type="email"
            value={email}
            onChange={(e) => { setEmail(e.target.value); setFieldError(undefined) }}
            error={fieldError && t(fieldError)}
            autoComplete="email"
            required
          />
          <Button type="submit" variant="primary" size="lg" loading={loading} className="mt-1 w-full">
            {t('recovery.sendLink')}
          </Button>
        </form>
      )}
    </Shell>
  )
}

// ---------------------------------------------------------------------------
// /reset-password?token=…
// ---------------------------------------------------------------------------
/**
 * Reads ?token= once, then removes it from the address bar and history so the
 * single-use credential isn't left in browser history or sent as a Referer.
 */
function useOneTimeToken(): string {
  const [params] = useSearchParams()
  const [token] = useState(() => params.get('token') ?? '')
  useEffect(() => {
    if (token) window.history.replaceState(window.history.state, '', window.location.pathname)
  }, [token])
  return token
}

export function ResetPasswordPage() {
  const token = useOneTimeToken()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const t = useT()
  const [fieldErrors, setFieldErrors] = useState<{ password?: MessageId; confirm?: MessageId }>({})
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const errs: typeof fieldErrors = {}
    if (password.length < 8) errs.password = 'register.passwordTooShort'
    if (confirm !== password) errs.confirm = 'register.passwordMismatch'
    setFieldErrors(errs)
    if (Object.keys(errs).length > 0) return
    setLoading(true)
    setError(null)
    try {
      await authApi.resetPassword(token, password)
      setDone(true)
    } catch (err: unknown) {
      setError(errorMessage(err, {
        401: t('recovery.linkExpired'),
      }))
    } finally {
      setLoading(false)
    }
  }

  if (!token) {
    return (
      <Shell title={t('recovery.resetTitle')}>
        <Banner kind="error">{t('recovery.linkIncomplete')}</Banner>
        <LinkButton to="/forgot-password" variant="secondary" size="lg" className="w-full">{t('recovery.newLink')}</LinkButton>
      </Shell>
    )
  }

  return (
    <Shell title={t('recovery.resetTitle')} hideBack={done}>
      {done ? (
        <>
          <Banner kind="success">{t('recovery.changed')}</Banner>
          <LinkButton to="/login" variant="primary" size="lg" className="w-full">{t('login.submit')}</LinkButton>
        </>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
          {error && (
            <Banner kind="error" inForm>
              {error}
              <Link to="/forgot-password" className="ml-1 font-semibold underline underline-offset-2">{t('recovery.newLink')}</Link>
            </Banner>
          )}
          <Input
            label={t('recovery.newPassword')}
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={fieldErrors.password && t(fieldErrors.password)}
            hint={t('recovery.passwordHint')}
            autoComplete="new-password"
            required
          />
          <Input
            label={t('recovery.confirmNewPassword')}
            type="password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            error={fieldErrors.confirm && t(fieldErrors.confirm)}
            autoComplete="new-password"
            required
          />
          <Button type="submit" variant="primary" size="lg" loading={loading} className="mt-1 w-full">
            {t('recovery.changePassword')}
          </Button>
        </form>
      )}
    </Shell>
  )
}

// ---------------------------------------------------------------------------
// /verify-email?token=…
// ---------------------------------------------------------------------------
export function VerifyEmailPage() {
  const token = useOneTimeToken()
  const started = useRef(false)
  const [state, setState] = useState<'verifying' | 'done' | 'error'>(token ? 'verifying' : 'error')
  const t = useT()
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    // The token is single-use: never send it twice (React StrictMode runs effects twice).
    if (!token || started.current) return
    started.current = true
    authApi.verifyEmail(token)
      .then(() => setState('done'))
      .catch((err: unknown) => {
        setMessage(errorMessage(err, { 401: t('recovery.confirmExpired') }))
        setState('error')
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  return (
    <Shell title={t('recovery.verifyTitle')}>
      {state === 'verifying' && <p role="status" className="text-sm text-text-secondary">{t('recovery.verifying')}</p>}
      {state === 'done' && <Banner kind="success">{t('recovery.verified')}</Banner>}
      {state === 'error' && <Banner kind="error">{message ?? t('recovery.confirmIncomplete')}</Banner>}
    </Shell>
  )
}
