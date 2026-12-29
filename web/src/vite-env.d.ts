/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string
  /** "true" on the season-simulation test site: shows the simulation bar. */
  readonly VITE_SIM?: string
  /** Where crash reports go (#359). Not a secret. Unset: no crash reports. */
  readonly VITE_SENTRY_DSN?: string
}

/** Set by vite.config.ts at build time. */
declare const __APP_VERSION__: string
declare const __APP_COMMIT__: string

interface ImportMeta {
  readonly env: ImportMetaEnv
}
