import en from '../../src/i18n/locales/en.json'

/**
 * Cloudflare Pages Function for invite links. The page itself is the normal web
 * app; only the title and description in the HTML name the league, because chat
 * apps build their link preview from the HTML and run no JavaScript (#391).
 * Whatever goes wrong, the visitor gets the normal page.
 */

// The same address the web app uses (VITE_API_BASE_URL in deploy-web.yml).
const API = 'https://pitwall.guru'
const APP = 'https://app.pitwall.guru'
// The chat app waits for this, and so does a person opening the link.
const TIMEOUT_MS = 1500

interface Context {
  params: { key: string }
  next: () => Promise<Response>
}

interface MetaElement {
  setAttribute(name: string, value: string): void
  setInnerContent(text: string): void
}

interface Rewriter {
  on(selector: string, handlers: { element(el: MetaElement): void }): Rewriter
  transform(response: Response): Response
}

// Part of the Cloudflare runtime; its types are not worth a dependency here.
declare const HTMLRewriter: new () => Rewriter

export async function onRequestGet({ params, next }: Context): Promise<Response> {
  const [page, league] = await Promise.all([next(), lookUp(params.key)])
  if (!league) return page

  const title = en['invite.linkTitle'].replace('{league}', () => league.name)
  const description = en['invite.linkDescription'].replace('{count}', () => String(league.memberCount))
  const content = (value: string) => ({ element: (el: MetaElement) => el.setAttribute('content', value) })

  return new HTMLRewriter()
    .on('title', { element: (el) => el.setInnerContent(title) })
    .on('meta[property="og:title"]', content(title))
    .on('meta[property="og:description"]', content(description))
    // Facebook merges links with the same og:url into one preview.
    .on('meta[property="og:url"]', content(`${APP}/join/${encodeURIComponent(params.key)}`))
    .on('meta[name="description"]', content(description))
    .transform(page)
}

async function lookUp(key: string): Promise<{ name: string; memberCount: number } | null> {
  try {
    const res = await fetch(`${API}/invites/${encodeURIComponent(decodeURIComponent(key))}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      // One link in a group chat is fetched many times; the API limits these requests.
      cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': 300, '400-599': 0 } },
    } as RequestInit)
    if (!res.ok) return null
    const league = (await res.json()) as { name?: unknown; memberCount?: unknown }
    return typeof league.name === 'string' && typeof league.memberCount === 'number'
      ? { name: league.name, memberCount: league.memberCount }
      : null
  } catch {
    return null
  }
}
