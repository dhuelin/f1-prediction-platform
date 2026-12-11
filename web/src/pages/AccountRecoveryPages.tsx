import React, { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Button, LinkButton } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Card } from '@/components/ui/Card'
import { ThemeToggle } from '@/components/ui/ThemeToggle'
import { Disclaimer } from '@/components/layout/Disclaimer'
import * as authApi from '@/api/auth'
import { errorMessage } from '@/lib/errors'

function Shell({ subtitle, children }: { subtitle: string; children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-screen items-center justify-center bg-bg px-4 py-8">
      <div className="absolute right-4 top-4">
        <ThemeToggle />
      </div>
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <h1 className="text-3xl font-bold tracking-tight text-text-primary">
            Pitwall <span className="text-brand">Guru</span>
          </h1>
          <p className="mt-2 text-text-secondary">{subtitle}</p>
        </div>
        <Card>{children}</Card>
        <p className="mt-4 text-center text-sm text-text-secondary">
          <Link to="/login" className="text-brand underline underline-offset-2">Back to sign in</Link>
        </p>
        <Disclaimer className="mt-6 text-center" />
      </div>
    </div>
  )
}

function Banner({ kind, children }: { kind: 'error' | 'success'; children: React.ReactNode }) {
  return (
    <div
      role={kind === 'error' ? 'alert' : 'status'}
      className={
        kind === 'error'
          ? 'mb-4 rounded-md border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-danger'
          : 'mb-4 rounded-md border border-green-500/30 bg-green-500/10 px-4 py-3 text-sm text-success'
      }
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
  const [fieldError, setFieldError] = useState<string | undefined>()
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const [loading, setLoading] = useState(false)

  useEffect(() => { document.title = 'Reset password · Pitwall Guru' }, [])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setFieldError('Enter a valid email address.')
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
    <Shell subtitle="Reset your password">
      {sent ? (
        <Banner kind="success">
          If an account exists for <strong>{email}</strong>, we’ve sent a link to reset the
          password. It works for 15 minutes. Check your spam folder if it doesn’t arrive.
        </Banner>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
          {error && <Banner kind="error">{error}</Banner>}
          <p className="text-sm text-text-secondary">
            Enter the email you signed up with and we’ll send you a link to choose a new password.
          </p>
          <Input
            label="Email"
            type="email"
            value={email}
            onChange={(e) => { setEmail(e.target.value); setFieldError(undefined) }}
            error={fieldError}
            autoComplete="email"
            required
          />
          <Button type="submit" variant="primary" loading={loading} className="w-full">
            Send reset link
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
  const [fieldErrors, setFieldErrors] = useState<{ password?: string; confirm?: string }>({})
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const [loading, setLoading] = useState(false)

  useEffect(() => { document.title = 'Choose a new password · Pitwall Guru' }, [])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const errs: typeof fieldErrors = {}
    if (password.length < 8) errs.password = 'Password must be at least 8 characters.'
    if (confirm !== password) errs.confirm = 'Passwords do not match.'
    setFieldErrors(errs)
    if (Object.keys(errs).length > 0) return
    setLoading(true)
    setError(null)
    try {
      await authApi.resetPassword(token, password)
      setDone(true)
    } catch (err: unknown) {
      setError(errorMessage(err, {
        401: 'This reset link has expired or was already used. Ask for a new one.',
      }))
    } finally {
      setLoading(false)
    }
  }

  if (!token) {
    return (
      <Shell subtitle="Choose a new password">
        <Banner kind="error">This reset link is incomplete. Open the link from the email again, or ask for a new one.</Banner>
        <LinkButton to="/forgot-password" variant="secondary" className="w-full">Ask for a new link</LinkButton>
      </Shell>
    )
  }

  return (
    <Shell subtitle="Choose a new password">
      {done ? (
        <>
          <Banner kind="success">Your password has been changed. You can sign in with it now.</Banner>
          <LinkButton to="/login" variant="primary" className="w-full">Sign in</LinkButton>
        </>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
          {error && (
            <Banner kind="error">
              {error}{' '}
              <Link to="/forgot-password" className="underline">Ask for a new link</Link>
            </Banner>
          )}
          <Input
            label="New password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={fieldErrors.password}
            hint="At least 8 characters."
            autoComplete="new-password"
            required
          />
          <Input
            label="Confirm new password"
            type="password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            error={fieldErrors.confirm}
            autoComplete="new-password"
            required
          />
          <Button type="submit" variant="primary" loading={loading} className="w-full">
            Change password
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
  const [message, setMessage] = useState('This confirmation link is incomplete.')

  useEffect(() => { document.title = 'Confirm email · Pitwall Guru' }, [])

  useEffect(() => {
    // The token is single-use: never send it twice (React StrictMode runs effects twice).
    if (!token || started.current) return
    started.current = true
    authApi.verifyEmail(token)
      .then(() => setState('done'))
      .catch((err: unknown) => {
        setMessage(errorMessage(err, { 401: 'This confirmation link has expired or was already used.' }))
        setState('error')
      })
  }, [token])

  return (
    <Shell subtitle="Confirm your email">
      {state === 'verifying' && <p role="status" className="text-sm text-text-secondary">Confirming your email…</p>}
      {state === 'done' && <Banner kind="success">Your email is confirmed. Thanks!</Banner>}
      {state === 'error' && <Banner kind="error">{message}</Banner>}
    </Shell>
  )
}
