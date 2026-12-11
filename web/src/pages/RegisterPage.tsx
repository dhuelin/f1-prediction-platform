import React, { useState } from 'react'
import { usePageTitle } from '@/lib/usePageTitle'
import { useNavigate, useLocation, Link } from 'react-router-dom'
import { useAuthStore } from '@/store/authStore'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Card } from '@/components/ui/Card'
import { ThemeToggle } from '@/components/ui/ThemeToggle'
import { Disclaimer } from '@/components/layout/Disclaimer'
import { useT, type MessageId } from '@/i18n'

type FieldErrors = Partial<Record<'displayName' | 'email' | 'password' | 'confirmPassword', MessageId>>

function validate(
  displayName: string,
  email: string,
  password: string,
  confirmPassword: string,
): FieldErrors {
  const errors: FieldErrors = {}
  if (!displayName.trim()) errors.displayName = 'register.displayNameRequired'
  if (!email) errors.email = 'register.emailRequired'
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = 'register.emailInvalid'
  if (!password) errors.password = 'register.passwordRequired'
  else if (password.length < 8) errors.password = 'register.passwordTooShort'
  if (!confirmPassword) errors.confirmPassword = 'register.confirmRequired'
  else if (confirmPassword !== password) errors.confirmPassword = 'register.passwordMismatch'
  return errors
}

export function RegisterPage() {
  const t = useT()
  usePageTitle(t('register.pageTitle'))
  const navigate = useNavigate()
  const location = useLocation()
  // Back to where sign-up started, e.g. an invite link (/join/…).
  const from = (location.state as { from?: { pathname: string } } | null)?.from?.pathname ?? '/'
  const { register, isLoading, error, clearError } = useAuthStore()

  const [displayName, setDisplayName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const errors = validate(displayName, email, password, confirmPassword)
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors)
      return
    }
    setFieldErrors({})
    clearError()
    try {
      await register(email, password, displayName)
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
            {/* eslint-disable-next-line formatjs/no-literal-string-in-jsx -- brand name */}
            Pitwall <span className="text-brand">Guru</span>
          </h1>
          <p className="mt-2 text-text-secondary">{t('register.subtitle')}</p>
        </div>

        <Card>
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
              label={t('register.displayNameLabel')}
              type="text"
              value={displayName}
              onChange={(e) => {
                setDisplayName(e.target.value)
                setFieldErrors((prev) => ({ ...prev, displayName: undefined }))
              }}
              error={fieldErrors.displayName && t(fieldErrors.displayName)}
              placeholder={t('register.displayNamePlaceholder')}
              autoComplete="name"
              required
            />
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
              placeholder={t('register.passwordPlaceholder')}
              autoComplete="new-password"
              required
            />
            <Input
              label={t('register.confirmLabel')}
              type="password"
              value={confirmPassword}
              onChange={(e) => {
                setConfirmPassword(e.target.value)
                setFieldErrors((prev) => ({ ...prev, confirmPassword: undefined }))
              }}
              error={fieldErrors.confirmPassword && t(fieldErrors.confirmPassword)}
              placeholder={t('register.passwordPlaceholder')}
              autoComplete="new-password"
              required
            />

            <Button type="submit" variant="primary" loading={isLoading} className="w-full mt-1">
              {t('register.submit')}
            </Button>
          </form>
        </Card>

        <p className="mt-4 text-center text-sm text-text-secondary">
          {t('register.haveAccount')}{' '}
          <Link to="/login" state={location.state} className="text-brand underline underline-offset-2">
            {t('login.submit')}
          </Link>
        </p>

        <Disclaimer className="mt-8 text-center" />
      </div>
    </div>
  )
}

export default RegisterPage
