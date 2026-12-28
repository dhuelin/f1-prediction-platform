import React from 'react'
import { Emblem, Stripes, Wordmark } from '@/components/brand/Brand'
import { Disclaimer } from '@/components/layout/Disclaimer'
import { VersionLine } from '@/debug/VersionLine'

export interface AuthShellProps {
  /** The page name: the heading, visually hidden when there is a subtitle. */
  title: string
  /** One line under the wordmark. Without it, the title is shown there. */
  subtitle?: string
  children: React.ReactNode
}

/**
 * Sign in and Create account. Stays dark in light mode (`ink`), like the Home
 * hero: emblem, wordmark and the stripe motif, with the form straight on the
 * background.
 */
export function AuthShell({ title, subtitle, children }: AuthShellProps) {
  return (
    <div className="ink relative flex min-h-dvh flex-col overflow-hidden bg-bg">
      <Stripes className="h-[230px] w-[230px] md:h-[340px] md:w-[340px]" />
      <main className="relative mx-auto flex w-full max-w-[420px] flex-1 flex-col px-6 pb-6 pt-16 md:justify-center md:pt-6">
        <Emblem size={112} />
        <div className="mt-4">
          <Wordmark tone="onDark" height={40} />
        </div>
        {subtitle ? (
          <>
            <h1 className="sr-only">{title}</h1>
            <p className="mb-7 mt-3 text-[17px] text-text-secondary">{subtitle}</p>
          </>
        ) : (
          <h1 className="mb-7 mt-3 font-sans text-[17px] font-normal tracking-normal text-text-secondary">{title}</h1>
        )}
        {children}
        <Disclaimer className="mt-auto pt-10 text-center md:mt-0" />
        <VersionLine />
      </main>
    </div>
  )
}
