import { expect, test } from '@playwright/test'

/** The usage page shows which links bring players (#393): the link has to survive the redirects to sign-up. */
for (const [link, source] of [
  ['/?ref=reddit', 'reddit'], ['/join/ABCDEF1234', 'invite'], ['/join/ABCDEF1234?ref=discord', 'discord'], ['/', null],
] as const) {
  test(`${link} reports ${source ?? 'no source'} once after sign-up`, async ({ page }) => {
    const calls: string[] = []
    const reported: unknown[] = []
    await page.route('http://api.test/**', async (route) => {
      const request = route.request()
      const path = new URL(request.url()).pathname
      const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
      calls.push(path)
      if (path === '/analytics/source') {
        reported.push({ body: request.postDataJSON(), signedIn: request.headers().authorization })
        return route.fulfill({ status: 204, headers })
      }
      if (path === '/auth/register') return route.fulfill({ status: 201, headers, json: { accessToken: 'a', refreshToken: 'r', expiresIn: 900 } })
      if (path === '/auth/me') return route.fulfill({ headers, json: { id: 'u1', email: 'anna@example.com', username: 'anna', emailVerified: false, createdAt: '' } })
      if (path.includes('preview') || path.includes('invite')) return route.fulfill({ headers, json: { leagueId: 'l1', name: 'Sunday League', visibility: 'PRIVATE', memberCount: 2 } })
      return route.fulfill({ status: 404, headers, json: {} })
    })
    await page.goto(link)
    if (link.startsWith('/join/')) await expect(page.getByText('Sunday League')).toBeVisible()
    await page.locator('a[href="/register"]').click()
    await page.getByLabel('Display name').fill('anna')
    await page.getByLabel('Email').fill('anna@example.com')
    await page.locator('input[type=password]').first().fill('securepass123')
    await page.locator('input[type=password]').last().fill('securepass123')
    await page.locator('button[type=submit]').click()
    await expect.poll(() => calls).toContain('/auth/me')
    await expect(page).not.toHaveURL(/register/)
    expect(reported).toEqual(source ? [{ body: { source }, signedIn: 'Bearer a' }] : [])
  })
}
