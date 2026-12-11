import { useEffect } from 'react'

export const APP_NAME = 'Pitwall Guru'

/** Sets the browser tab title to "<title> · Pitwall Guru" (or just the app name). */
export function usePageTitle(title?: string | null) {
  useEffect(() => {
    document.title = title ? `${title} · ${APP_NAME}` : APP_NAME
  }, [title])
}
