import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { api, ApiError } from '../lib/api'
import { BookPage } from '../pages/BookPage'

let dayChanged: () => void
vi.mock('../lib/live', () => ({
  useLive: (_key: string, _join: unknown, handlers: { dayChanged: () => void }) => {
    dayChanged = handlers.dayChanged
    return 'live'
  },
}))

let free = 1

beforeEach(() => {
  free = 1
  vi.spyOn(api, 'shop').mockResolvedValue({ name: 'Shop', timeZone: 'Europe/London', today: '2026-12-28', lastDay: '2027-01-27', closedOn: [0] })
  vi.spyOn(api, 'services').mockResolvedValue([{ id: 3, name: 'Brake service', description: 'Pads.', minutes: 60, price: 42 }])
  vi.spyOn(api, 'day').mockImplementation(async (date) => ({
    date, open: true, times: [{ start: '10:00', freeBenches: free }, { start: '13:00', freeBenches: 3 }],
  }))
  vi.spyOn(api, 'book').mockResolvedValue({
    code: 'K7M2-9QXT', service: 'Brake service', bike: 'Blue tourer', price: 42, minutes: 60,
    date: '2026-12-28', start: '10:00', status: 'Booked', canCancel: true, steps: [],
  })
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })

const show = () => render(
  <QueryClientProvider client={new QueryClient()}>
    <MemoryRouter>
      <Routes>
        <Route path="/" element={<BookPage />} />
        <Route path="/ticket/:code" element={<p>Ticket page</p>} />
      </Routes>
    </MemoryRouter>
  </QueryClientProvider>,
)

async function pick(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('radio', { name: /Brake service/ }))
  await user.click(await screen.findByRole('radio', { name: /^10:00/ }))
}
async function fillIn(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Name'), 'Test Rider')
  await user.type(screen.getByLabelText('Phone'), '07700 900999')
  await user.type(screen.getByLabelText('Bike'), 'Blue tourer')
}

it('sends the booking and opens the ticket', async () => {
  const user = userEvent.setup()
  show()
  await pick(user)
  await fillIn(user)
  await user.click(screen.getByRole('button', { name: 'Book this repair' }))
  expect(await screen.findByText('Ticket page')).toBeInTheDocument()
  expect(api.book).toHaveBeenCalledWith({
    serviceId: 3, date: '2026-12-28', start: '10:00', customerName: 'Test Rider', phone: '07700 900999', bike: 'Blue tourer', problem: '',
  })
})

it('says what is missing instead of sending half a booking', async () => {
  const user = userEvent.setup()
  show()
  await screen.findByRole('radio', { name: /Brake service/ })
  Element.prototype.scrollIntoView = vi.fn()
  await user.click(screen.getByRole('button', { name: 'Book this repair' }))
  expect(screen.getByText('Choose what the bike needs first.')).toBeInTheDocument()
  expect(screen.getByText('Enter a phone number we can call.')).toBeInTheDocument()
  expect(api.book).not.toHaveBeenCalled()
})

it('lets go of a time that someone else takes while you type, and keeps your details', async () => {
  const user = userEvent.setup()
  show()
  await pick(user)
  await fillIn(user)
  free = 0
  await act(async () => dayChanged())
  expect(await screen.findByText(/10:00 was just taken/)).toBeInTheDocument()
  expect(screen.getByRole('radio', { name: /^10:00/ })).toBeDisabled()
  expect(screen.getByLabelText('Name')).toHaveValue('Test Rider')
})

it('explains when the time goes at the very last moment', async () => {
  vi.mocked(api.book).mockRejectedValue(new ApiError('That time was just taken. Please pick another one.', 409, 'slot-taken'))
  const user = userEvent.setup()
  show()
  await pick(user)
  await fillIn(user)
  await user.click(screen.getByRole('button', { name: 'Book this repair' }))
  expect(await screen.findByText(/10:00 was just taken/)).toBeInTheDocument()
})
