import React from 'react'
import { createBrowserRouter, Navigate } from 'react-router-dom'
import { ProtectedRoute } from './ProtectedRoute'
import { AppLayout } from '@/components/layout/AppLayout'

import { LoginPage } from '@/pages/LoginPage'
import { RegisterPage } from '@/pages/RegisterPage'
import { ForgotPasswordPage, ResetPasswordPage, VerifyEmailPage } from '@/pages/AccountRecoveryPages'
import { HomePage } from '@/pages/HomePage'
import { JoinPage } from '@/pages/JoinPage'
import { LiveRaceDashboardPage } from '@/pages/LiveRaceDashboardPage'
import { PredictPage } from '@/pages/PredictPage'
import { PredictRedirect } from '@/pages/PredictRedirect'
import { LeaguesPage } from '@/pages/LeaguesPage'
import { LeagueDetailPage } from '@/pages/LeagueDetailPage'
import { HistoryPage } from '@/pages/HistoryPage'
import { ProfilePage } from '@/pages/ProfilePage'
import { UsagePage } from '@/pages/UsagePage'
import { ReportedNamesPage } from '@/pages/ReportedNamesPage'
import { DebugPage } from '@/pages/DebugPage'

function Protected({ children }: { children: React.ReactNode }) {
  return (
    <ProtectedRoute>
      <AppLayout>{children}</AppLayout>
    </ProtectedRoute>
  )
}

/** Signed-out pages have no app layout; this gives them their one main landmark (#182). */
function Public({ children }: { children: React.ReactNode }) {
  return <main>{children}</main>
}

export const router = createBrowserRouter([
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
    element: (
      <Protected>
        <LiveRaceDashboardPage />
      </Protected>
    ),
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
])

export default router
