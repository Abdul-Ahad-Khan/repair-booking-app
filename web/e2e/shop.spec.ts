import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Browser, type Page } from '@playwright/test'

/** A visitor with their own browser, as if on their own computer. */
const visitor = async (browser: Browser, size?: { width: number; height: number }) =>
  (await browser.newContext(size ? { viewport: size } : {})).newPage()

const FREE = /, (free|last one)$/

async function choose(page: Page, daysAhead: number, time: string | RegExp) {
  await page.goto('/')
  await page.getByRole('radio', { name: /Brake service/ }).check()
  for (let week = 0; week < Math.floor(daysAhead / 7); week++) await page.getByRole('button', { name: 'Later days' }).click()
  await page.getByRole('radiogroup', { name: 'Day' }).getByRole('radio').nth(daysAhead % 7).check()
  await page.getByRole('radio', { name: time }).first().check()
}

async function fillIn(page: Page, name: string, bike: string) {
  await page.getByLabel('Name').fill(name)
  await page.getByLabel('Phone').fill('07700 900888')
  await page.getByLabel('Bike').fill(bike)
}

async function signIn(page: Page, who = 'mechanic') {
  await page.goto('/staff/board')
  await page.getByLabel('Email').fill(`${who}@example.com`)
  await page.getByLabel('Password').fill('demo-workshop')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByText('Updating live')).toBeVisible()
}

/** Days from today to a weekday at least a week away, so demo bookings aren't in the way. */
const quietDay = (offset: number) => {
  let ahead = 8 + offset
  while (new Date(Date.now() + ahead * 86_400_000).getUTCDay() === 0) ahead++
  return ahead
}

test('a booking appears on the staff board, and the ticket follows the job live', async ({ browser }) => {
  const staff = await visitor(browser)
  const customer = await visitor(browser)
  const bike = `Red tandem ${Date.now() % 100000}`
  await signIn(staff)

  const ahead = quietDay(0)
  await choose(customer, ahead, FREE)
  await fillIn(customer, 'Ida Moss', bike)
  await customer.getByRole('button', { name: 'Book this repair' }).click()
  await expect(customer.getByRole('heading', { name: "You're booked in." })).toBeVisible()

  // No reload anywhere below this line.
  await expect(staff.getByText(/New booking: Brake service/)).toBeVisible()
  const day = await customer.locator('dt:has-text("Day") + dd').innerText()
  while (!(await staff.getByRole('heading', { name: day }).isVisible())) await staff.getByRole('button', { name: 'Next day' }).click()
  await staff.getByRole('button', { name: new RegExp(bike) }).click()
  await staff.getByRole('button', { name: 'Start the job' }).click()
  await expect(customer.getByRole('heading', { name: "It's on the workbench." })).toBeVisible()
  await staff.getByRole('button', { name: 'Mark as ready' }).click()
  await expect(customer.getByRole('heading', { name: /It's ready/ })).toBeVisible()
})

test('a time that fills up disappears while someone else is looking at it', async ({ browser, request }) => {
  const slow = await visitor(browser)
  const shop = await (await request.get('/api/shop')).json()
  const ahead = quietDay(2)
  const date = new Date(Date.parse(shop.today) + ahead * 86_400_000).toISOString().slice(0, 10)
  const day = await (await request.get(`/api/availability?date=${date}&serviceId=3`)).json()
  const { start, freeBenches } = day.times.find((t: { freeBenches: number }) => t.freeBenches > 0)

  await choose(slow, ahead, new RegExp(`^${start}`))
  await fillIn(slow, 'Slow Typer', 'Grey hybrid')
  await expect(slow.getByText('Updating live')).toBeVisible()

  for (let i = 0; i < freeBenches; i++) {
    const answer = await request.post('/api/bookings', {
      data: { serviceId: 3, date, start, customerName: 'Quick Clicker', phone: '07700 900777', bike: 'Black racer' },
    })
    expect(answer.status()).toBe(201)
  }
  await expect(slow.getByText(`${start} was just taken. Please pick another time.`)).toBeVisible()
  await expect(slow.getByRole('radio', { name: new RegExp(`^${start}`) })).toBeDisabled()
  await expect(slow.getByLabel('Name')).toHaveValue('Slow Typer')
})

test('staff can add, move and cancel a booking', async ({ page }) => {
  await signIn(page)
  const bike = `Counter bike ${Date.now() % 100000}`
  for (let i = 0; i < 7; i++) await page.getByRole('button', { name: 'Next day' }).click()
  await page.getByRole('button', { name: /Add a booking/ }).first().click()
  await page.getByLabel('Job').click()
  await page.getByRole('option', { name: /Puncture repair/ }).click()
  await fillIn(page, 'Walk In', bike)
  await page.getByRole('button', { name: 'Add the booking' }).click()

  const card = page.getByRole('button', { name: new RegExp(bike) })
  await card.click()
  await page.getByRole('button', { name: 'Move' }).click()
  const dialog = page.getByRole('dialog')
  const time = dialog.getByRole('radio', { name: FREE }).last()
  const to = (await time.getAttribute('aria-label'))!.slice(0, 5)
  await time.check()
  await dialog.getByRole('button', { name: 'Move the booking' }).click()
  await expect(page.getByRole('button', { name: new RegExp(`^${to}, Puncture repair, ${bike}`) })).toBeVisible()

  await page.getByRole('button', { name: 'Cancel booking' }).click()
  await page.getByRole('button', { name: 'Yes, cancel it' }).click()
  await expect(card).toHaveCount(0)
})

test('screens fit a phone and pass the accessibility check', async ({ browser }) => {
  for (const size of [{ width: 1366, height: 900 }, { width: 360, height: 740 }]) {
    const page = await visitor(browser, size)
    const check = async (name: string) => {
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()
      expect(violations.map((v) => `${name}: ${v.id} ${v.nodes[0]?.html}`)).toEqual([])
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
    }
    await choose(page, quietDay(1), FREE)
    await check('booking')
    await page.goto('/ticket')
    await check('find a ticket')
    await signIn(page, 'owner')
    await page.getByRole('button', { name: /Full service/ }).first().click()
    await page.waitForTimeout(400) // the panel slides in on a phone
    await check('board')
    await page.goto('/staff/prices')
    await expect(page.getByRole('heading', { name: 'Full service' })).toBeVisible()
    await check('prices')
  }
})
