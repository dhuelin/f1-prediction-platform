import React, { lazy, Suspense } from 'react'
import { createBrowserRouter, Navigate, type RouteObject } from 'react-router-dom'
import { ProtectedRoute } from './ProtectedRoute'
import { Skeleton, SkeletonGroup } from '@/components/ui/StateMessage'
import { useT } from '@/i18n'
import { LIVE_SCREEN } from '@/lib/features'
import { AppLayout } from '@/components/layout/AppLayout'

import { LoginPage } from '@/pages/LoginPage'
import { RegisterPage } from '@/pages/RegisterPage'
import { HomePage } from '@/pages/HomePage'
import { JoinPage } from '@/pages/JoinPage'
import { PredictPage } from '@/pages/PredictPage'
import { PredictRedirect } from '@/pages/PredictRedirect'
import { LeaguesPage } from '@/pages/LeaguesPage'
import { LeagueDetailPage } from '@/pages/LeagueDetailPage'
import { PageError } from '@/pages/PageError'
import { ProfilePage } from '@/pages/ProfilePage'

// Pages that few visits need are loaded when they are opened (#410).
const recovery = () => import('@/pages/AccountRecoveryPages')
const ForgotPasswordPage = lazy(() => recovery().then((m) => ({ default: m.ForgotPasswordPage })))
const ResetPasswordPage = lazy(() => recovery().then((m) => ({ default: m.ResetPasswordPage })))
const VerifyEmailPage = lazy(() => recovery().then((m) => ({ default: m.VerifyEmailPage })))
const LiveRaceDashboardPage = lazy(() => import('@/pages/LiveRaceDashboardPage').then((m) => ({ default: m.LiveRaceDashboardPage })))
const HistoryPage = lazy(() => import('@/pages/HistoryPage').then((m) => ({ default: m.HistoryPage })))
const UsagePage = lazy(() => import('@/pages/UsagePage').then((m) => ({ default: m.UsagePage })))
const ReportedNamesPage = lazy(() => import('@/pages/ReportedNamesPage').then((m) => ({ default: m.ReportedNamesPage })))
const DebugPage = lazy(() => import('@/pages/DebugPage').then((m) => ({ default: m.DebugPage })))

function PageLoading() {
  const t = useT()
  return (
    <SkeletonGroup label={t('common.pageLoading')} className="mx-auto max-w-3xl space-y-3 px-4 py-8">
      {[1, 2, 3].map((n) => <Skeleton key={n} className="h-12 w-full" />)}
    </SkeletonGroup>
  )
}

function Protected({ children }: { children: React.ReactNode }) {
  return (
    <ProtectedRoute>
      <AppLayout><Suspense fallback={<PageLoading />}>{children}</Suspense></AppLayout>
    </ProtectedRoute>
  )
}

/** Signed-out pages have no app layout; this gives them their one main landmark (#182). */
function Public({ children }: { children: React.ReactNode }) {
  return <main><Suspense fallback={<PageLoading />}>{children}</Suspense></main>
}

const routes: RouteObject[] = [
  // --- Public routes ---
  {
    path: '/login',
    element: <Public><LoginPage /></Public>,
  },
  {
    path: '/register',
    element: <Public><RegisterPage /></Public>,
  },
  { path: '/forgot-password', element: <Public><ForgotPasswordPage /></Public> },
  { path: '/reset-password', element: <Public><ResetPasswordPage /></Public> },
  { path: '/verify-email', element: <Public><VerifyEmailPage /></Public> },
  // Debug mode works signed out: sign-in problems need it most (#350).
  { path: '/debug', element: <Public><DebugPage /></Public> },
  // Invite links work logged out (#179).
  { path: '/join/:key', element: <Public><JoinPage /></Public> },

  // --- Protected routes (wrapped in AppLayout) ---
  {
    path: '/',
    element: (
      <Protected>
        <HomePage />
      </Protected>
    ),
  },
  {
    path: '/races/:raceId/live',
    element: LIVE_SCREEN ? (
      <Protected>
        <LiveRaceDashboardPage />
      </Protected>
    ) : <Navigate to="/" replace />,
  },
  // The Predict tab: redirects to the next race weekend.
  {
    path: '/predict',
    element: (
      <Protected>
        <PredictRedirect />
      </Protected>
    ),
  },
  {
    path: '/predict/:raceId',
    element: (
      <Protected>
        <PredictPage />
      </Protected>
    ),
  },
  {
    path: '/leagues',
    element: (
      <Protected>
        <LeaguesPage />
      </Protected>
    ),
  },
  {
    path: '/leagues/:leagueId',
    element: (
      <Protected>
        <LeagueDetailPage />
      </Protected>
    ),
  },
  {
    path: '/history',
    element: (
      <Protected>
        <HistoryPage />
      </Protected>
    ),
  },
  {
    path: '/profile',
    element: (
      <Protected>
        <ProfilePage />
      </Protected>
    ),
  },
  // Owner only (#351): the API answers 403 to everyone else.
  {
    path: '/admin/usage',
    element: (
      <Protected>
        <UsagePage />
      </Protected>
    ),
  },
  // Owner only (#387), the same way.
  {
    path: '/admin/names',
    element: (
      <Protected>
        <ReportedNamesPage />
      </Protected>
    ),
  },

  // --- Catch-all ---
  {
    path: '*',
    element: <Navigate to="/" replace />,
  },
]

export const router = createBrowserRouter([{ errorElement: <PageError />, children: routes }])

export default router
