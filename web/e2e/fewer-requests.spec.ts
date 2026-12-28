import { expect, test } from '@playwright/test'
import { fakeApi } from './api'

// Each round used to cost up to four requests before anything was shown (#410).
test('History asks for the season once and for a result when its round is opened', async ({ page }) => {
  const errors: string[] = []
  const asked: string[] = []
  page.on('request', (r) => {
    const url = new URL(r.url())
    if (url.host === 'api.test' && r.method() === 'GET') asked.push(url.pathname)
  })
  await fakeApi(page, errors)
  await page.goto('/history')
  const round = page.getByRole('button', { name: /United Arab Emirates/ })
  await expect(round).toContainText('10 of 10 exact')
  await page.waitForLoadState('networkidle')
  expect(asked.filter((path) => path.startsWith('/f1/races/') || path.endsWith('/standings') || path === '/f1/drivers')).toEqual([])
  expect(asked.filter((path) => path.startsWith('/predictions/'))).toEqual(['/predictions/mine'])

  await round.click()
  await expect(page.getByRole('table')).toContainText('Max Verstappen')
  await round.click()
  await round.click()
  await expect(page.getByRole('table')).toBeVisible()
  expect(asked.filter((path) => path.endsWith('/results'))).toHaveLength(1)
  expect(errors).toEqual([])
})

test('a page whose file is gone after a release loads the new version', async ({ page }) => {
  await fakeApi(page, [])
  let missing = true
  await page.route('**/assets/HistoryPage-*.js', (route) => (missing ? route.fulfill({ status: 404 }) : route.continue()))
  await page.goto('/profile')
  await expect(page.getByText('anna@example.com').filter({ visible: true }).first()).toBeVisible()
  page.once('framenavigated', () => { missing = false })
  await page.getByRole('link', { name: 'See every round' }).click()
  await expect(page).toHaveURL(/\/history$/)
  await expect(page.getByRole('button', { name: /United Arab Emirates/ })).toBeVisible()
})

test('a page that can’t be loaded at all says so', async ({ page }) => {
  await fakeApi(page, [])
  await page.route('**/assets/HistoryPage-*.js', (route) => route.fulfill({ status: 404 }))
  await page.goto('/history')
  await expect(page.getByText('Couldn’t load this page.')).toBeVisible()
})

test('a result that can’t be loaded can be asked for again', async ({ page }) => {
  await fakeApi(page, [])
  let down = true
  await page.route('http://api.test/f1/races/2026-22/results**', (route) => (down ? route.abort() : route.fallback()))
  await page.goto('/history')
  const round = page.getByRole('button', { name: /United Arab Emirates/ })
  await round.click()
  await expect(page.getByText('Couldn’t load the results.')).toBeVisible()
  down = false
  await page.getByRole('button', { name: 'Retry' }).click()
  await expect(page.getByRole('table')).toContainText('Max Verstappen')
})
