/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string
  /** "true" on the season-simulation test site: shows the simulation bar. */
  readonly VITE_SIM?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
