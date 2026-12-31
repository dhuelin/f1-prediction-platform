import { expect, test, type Page } from '@playwright/test'
import { fakeApi } from './api'

let errors: string[]
test.beforeEach(({ page }) => {
  errors = []
  page.on('pageerror', (e) => errors.push(e.message))
})
test.afterEach(() => expect(errors, 'errors in the browser').toEqual([]))

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
const answer = (page: Page, path: string, json: unknown) =>
  page.route((url) => url.host === 'api.test' && url.pathname === path, (route) =>
    route.request().method() === 'OPTIONS' ? route.fulfill({ status: 204, headers: cors }) : route.fulfill({ json, headers: cors }))

const firstPick = (page: Page) => page.getByRole('button', { name: /^Pick .+ for P/ }).first()

test('leaving Predict with unsaved picks asks first', async ({ page }) => {
  await fakeApi(page, errors)
  await page.goto('/predict/2027-01')
  await expect(firstPick(page)).toBeVisible()

  // Nothing changed: no question.
  await page.getByRole('link', { name: 'Home' }).last().click()
  await expect(page).toHaveURL('/')
  await page.goto('/predict/2027-01')

  await firstPick(page).click()
  await page.getByRole('link', { name: 'Home' }).last().click()
  const dialog = page.getByRole('dialog', { name: 'Leave without saving?' })
  await dialog.getByRole('button', { name: 'Keep editing' }).click()
  await expect(page).toHaveURL(/predict\/2027-01/)
  await expect(page.getByRole('button', { name: /picked P1/ })).toBeVisible()

  // Switching to the sprint loses the picks too.
  await page.getByRole('button', { name: 'Sprint', exact: true }).click()
  await dialog.getByRole('button', { name: 'Discard changes' }).click()
  await expect(page).toHaveURL(/session=sprint/)
  await expect(page.getByRole('button', { name: /picked P1/ })).toHaveCount(0)
})

test('after the lock there is no form', async ({ page }) => {
  await fakeApi(page, errors)
  await page.goto('/predict/2027-01')
  await firstPick(page).click()
  await page.clock.setFixedTime(new Date('2027-03-13T16:00:01Z'))
  await page.clock.runFor(2_000)
  await expect(page.getByText('You didn’t make one for this race.')).toBeVisible()
  await expect(firstPick(page)).toHaveCount(0)
  // And nothing left to lose.
  await page.getByRole('link', { name: 'Home' }).last().click()
  await expect(page).toHaveURL('/')
})

test('drivers without a race are behind a button', async ({ page }) => {
  await fakeApi(page, errors)
  const drivers = Array.from({ length: 30 }, (_, i) => {
    const code = `D${String(i).padStart(2, '0')}`
    return { id: code, code, name: `Driver ${i}`, team: 'Team', number: i, nationality: '', season: 2026 }
  })
  await answer(page, '/f1/drivers', drivers)
  await answer(page, '/f1/standings/drivers', {
    season: 2026, drivers: drivers.slice(0, 22).map((d, i) => ({ position: i + 1, driverCode: d.code, points: 0 })),
  })
  await page.goto('/predict/2027-01')
  const picks = page.getByRole('button', { name: /^Pick .+ for P/ })
  await expect(picks).toHaveCount(22)
  await page.getByRole('button', { name: 'Show 8 reserve drivers' }).first().click()
  await expect(picks).toHaveCount(30)
  await expect(page.getByRole('button', { name: /^Pick Driver 22 for/ })).toBeFocused()
})

test('Escape closes the user menu', async ({ page }) => {
  await fakeApi(page, errors)
  await page.goto('/leagues')
  const menu = page.getByRole('button', { name: 'User menu' })
  await menu.click()
  await expect(page.getByRole('link', { name: 'History' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('link', { name: 'History' })).toHaveCount(0)
  await expect(menu).toBeFocused()
})

test('the confirmation email can be sent again', async ({ page }) => {
  await fakeApi(page, errors)
  await answer(page, '/auth/me', { id: 'u1', email: 'anna@example.com', username: 'anna', emailVerified: false, canConfirmEmail: true, createdAt: '' })
  await answer(page, '/auth/resend-verification', {})
  await page.goto('/profile')
  const sent = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/auth/resend-verification'))
  await page.getByRole('button', { name: 'Send the email again' }).click()
  expect((await sent).postData()).toBe('email=anna%40example.com')
  expect((await sent).headers()['content-type']).toContain('application/x-www-form-urlencoded')
  await expect(page.getByText('Check your inbox.')).toBeVisible()
})

test('deleting the account says so', async ({ page }) => {
  await fakeApi(page, errors)
  await answer(page, '/auth/me', {})
  await page.goto('/profile')
  await page.getByRole('button', { name: 'Delete account' }).click()
  await page.getByLabel('Type DELETE to confirm').fill('DELETE')
  await page.getByRole('button', { name: 'Delete forever' }).click()
  await expect(page.getByText('Your account and its data have been deleted.')).toBeVisible()
})

test('a display name that is too short is named', async ({ page }) => {
  await page.goto('/register')
  await page.getByLabel('Display name').fill('Al')
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByText('Display name must be 3 to 50 characters.')).toBeVisible()
})
