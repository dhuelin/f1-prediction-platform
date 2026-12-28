import { readFileSync } from 'fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { onRequestGet } from '../../functions/join/[key]'

// The function falls back to the normal page without a word, so a renamed API
// field or a changed tag in index.html would go unnoticed without these tests.
let edits: Record<string, string>
const page = new Response('page')

beforeEach(() => {
  edits = {}
  vi.stubGlobal('HTMLRewriter', class {
    on(selector: string, h: { element(el: unknown): void }) {
      h.element({
        setAttribute: (_: string, v: string) => { edits[selector] = v },
        setInnerContent: (v: string) => { edits[selector] = v },
      })
      return this
    }
    transform(r: Response) { return r }
  })
})
afterEach(() => vi.unstubAllGlobals())

const open = (answer: () => Promise<Response>) => {
  vi.stubGlobal('fetch', vi.fn(answer))
  return onRequestGet({ params: { key: 'AB12' }, next: async () => page })
}

describe('invite link preview', () => {
  it('names the league, in tags that index.html has', async () => {
    await open(async () => Response.json({ name: 'Fans $& Friends', memberCount: 4 }))
    expect(edits.title).toBe('Join Fans $& Friends on Pitwall Guru')
    expect(edits['meta[property="og:title"]']).toBe(edits.title)
    expect(edits['meta[property="og:url"]']).toBe('https://app.pitwall.guru/join/AB12')
    expect(edits['meta[property="og:description"]']).toContain('Members: 4.')
    const html = readFileSync('index.html', 'utf8')
    for (const selector of Object.keys(edits)) {
      expect(html).toContain(`<${selector.replace('[', ' ').replace(']', '')}`)
    }
  })

  it('serves the normal page when the league is unknown or the API fails', async () => {
    const answers = [
      async () => new Response('{}', { status: 404 }),
      async () => new Response('<html>'),
      async () => Response.json({ title: 'renamed field' }),
      async () => { throw new Error('timeout') },
    ]
    for (const answer of answers) expect(await open(answer)).toBe(page)
    expect(edits).toEqual({})
  })
})
