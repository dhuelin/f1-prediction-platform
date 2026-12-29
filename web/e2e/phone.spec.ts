import { expect, test, type Page } from '@playwright/test'
import { fakeApi } from './api'

let errors: string[]
test.beforeEach(({ page }) => {
  errors = []
  page.on('pageerror', (e) => errors.push(e.message))
})
test.afterEach(() => expect(errors, 'errors in the browser').toEqual([]))

/** A row that can't shrink makes the page wider than the phone and pushes fixed bars away (#369). */
async function expectFits(page: Page) {
  const { content, screen } = await page.evaluate(() => ({ content: document.documentElement.scrollWidth, screen: window.screen.width }))
  expect(content, 'page width').toBeLessThanOrEqual(screen)
}

test('a prediction can be made and saved', async ({ page }) => {
  const saved = await fakeApi(page, errors)
  await page.goto('/predict')
  const pick = page.getByRole('button', { name: /^Pick .+ for P/ })
  for (let i = 0; i < 10; i++) await pick.first().click({ timeout: 5_000 })
  await expectFits(page)

  const save = page.getByRole('button', { name: 'Save prediction' })
  await expect(save).toBeInViewport({ ratio: 1 })
  await save.click()
  await expect(page.getByRole('status').getByText('Prediction saved.')).toBeAttached()
  await expectFits(page)
  // The sprint locks first, so the Predict tab opens on it.
  expect(saved.map((p) => [p.sessionType, p.rankedDriverCodes.length])).toEqual([['SPRINT', 10]])
})

for (const [path, text] of [
  ['/', 'Bahrain'],
  ['/leagues', 'The Extraordinarily Long Sunday Lunch League'],
  ['/leagues/l1', 'The Extraordinarily Long Sunday Lunch League'],
  ['/history', 'United Arab Emirates'],
  ['/profile', 'anna@example.com'],
] as const) {
  test(`${path} fits the screen`, async ({ page }) => {
    await fakeApi(page, errors)
    await page.goto(path)
    await expect(page.getByText(text).filter({ visible: true }).first()).toBeVisible()
    await page.waitForLoadState('networkidle')
    // Otherwise only the error message would have been measured.
    await expect(page.getByText(/Couldn.t load/)).toHaveCount(0)
    await expectFits(page)
  })
}

test('during a race, Home shows the saved prediction and no way to the hidden Live screen', async ({ page }) => {
  await fakeApi(page, errors, { duringRace: true })
  await page.goto('/races/2027-01/live')
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByText('The race has started.')).toBeVisible()
  await expect(page.getByText('Top 10 ranked')).toBeVisible()
  await expect(page.getByText('Follow live')).toHaveCount(0)
  await expectFits(page)
})
