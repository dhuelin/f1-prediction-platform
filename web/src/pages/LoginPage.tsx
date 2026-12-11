import React, { useState } from 'react'
import { usePageTitle } from '@/lib/usePageTitle'
import { useNavigate, useLocation, Link } from 'react-router-dom'
import { useAuthStore } from '@/store/authStore'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Card } from '@/components/ui/Card'
import { ThemeToggle } from '@/components/ui/ThemeToggle'
import { Disclaimer } from '@/components/layout/Disclaimer'

interface FieldErrors {
  email?: string
  password?: string
}

function validate(email: string, password: string): FieldErrors {
  const errors: FieldErrors = {}
  if (!email) errors.email = 'Email is required.'
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = 'Enter a valid email address.'
  if (!password) errors.password = 'Password is required.'
  return errors
}

export function LoginPage() {
  usePageTitle('Sign in')
  const navigate = useNavigate()
  const location = useLocation()
  const { login, isLoading, error, clearError } = useAuthStore()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const accountDeleted = (location.state as { accountDeleted?: boolean } | null)?.accountDeleted === true

  // ?next= comes from an expired session (api/client); only same-site paths count.
  const nextParam = new URLSearchParams(location.search).get('next')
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
    <div className="relative flex min-h-screen items-center justify-center bg-bg px-4 py-8">
      {/* Theme toggle — top right */}
      <div className="absolute right-4 top-4">
        <ThemeToggle />
      </div>

      <div className="w-full max-w-md">
        {/* Logo */}
        <div className="mb-8 text-center">
          <img src="/logo-mark.png" alt="" width={72} height={72} className="mx-auto mb-4 rounded-2xl" />
          <h1 className="text-3xl font-bold tracking-tight text-text-primary">
            Pitwall <span className="text-brand">Guru</span>
          </h1>
          <p className="mt-2 text-text-secondary">Sign in to your account</p>
        </div>

        <Card>
          {accountDeleted && (
            <div className="mb-4 rounded-md border border-green-500/30 bg-green-500/10 px-4 py-3 text-sm text-success" role="status">
              Your account and its data have been deleted.
            </div>
          )}
          {/* API error banner */}
          {error && (
            <div
              className="mb-4 rounded-md border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-danger"
              role="alert"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
            <Input
              label="Email"
              type="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value)
                setFieldErrors((prev) => ({ ...prev, email: undefined }))
              }}
              error={fieldErrors.email}
              placeholder="verstappen@redbull.com"
              autoComplete="email"
              required
            />
            <Input
              label="Password"
              type="password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value)
                setFieldErrors((prev) => ({ ...prev, password: undefined }))
              }}
              error={fieldErrors.password}
              placeholder="••••••••"
              autoComplete="current-password"
              required
            />

            <div className="flex justify-end">
              <Link
                to="/forgot-password"
                className="text-sm text-text-secondary hover:text-brand transition-colors"
              >
                Forgot password?
              </Link>
            </div>

            <Button type="submit" variant="primary" loading={isLoading} className="w-full mt-1">
              Sign in
            </Button>
          </form>
        </Card>

        <p className="mt-4 text-center text-sm text-text-secondary">
          Don&apos;t have an account?{' '}
          <Link to="/register" state={location.state} className="text-brand underline underline-offset-2">
            Create one
          </Link>
        </p>

        <Disclaimer className="mt-8 text-center" />
      </div>
    </div>
  )
}

export default LoginPage
