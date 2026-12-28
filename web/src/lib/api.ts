import type {
  Board, BoardBooking, Day, EditableService, NewBooking, Service, ShopInfo, Status, Ticket,
} from './types'

/** An answer from the API that says no, with a message for people and a code for the app. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    readonly fields: Record<string, string> = {},
  ) {
    super(message)
  }
}

let token: string | null = null
let onSignedOut = () => {}
export const setToken = (value: string | null) => { token = value }
export const whenSignedOut = (action: () => void) => { onSignedOut = action }

async function call<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let answer: Response
  try {
    answer = await fetch(`/api${path}`, {
      method,
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError("We can't reach the shop right now. Check your connection and try again.", 0)
  }
  if (answer.ok) return answer.json()

  if (answer.status === 401 && token) onSignedOut()
  if (answer.status === 429) throw new ApiError('Too many tries. Wait a minute, then try again.', 429)
  const problem = await answer.json().catch(() => ({}))
  const fields = Object.fromEntries(
    Object.entries((problem.errors ?? {}) as Record<string, string[]>)
      .map(([name, messages]) => [name.charAt(0).toLowerCase() + name.slice(1), messages[0] ?? '']),
  )
  throw new ApiError(problem.title ?? 'Something went wrong. Please try again.', answer.status, problem.code, fields)
}

export const api = {
  shop: () => call<ShopInfo>('/shop'),
  services: () => call<Service[]>('/services'),
  day: (date: string, serviceId: number) => call<Day>(`/availability?date=${date}&serviceId=${serviceId}`),
  book: (booking: NewBooking) => call<Ticket>('/bookings', 'POST', booking),
  ticket: (code: string) => call<Ticket>(`/bookings/${encodeURIComponent(code)}`),
  cancel: (code: string) => call<Ticket>(`/bookings/${encodeURIComponent(code)}/cancel`, 'POST'),

  signIn: (email: string, password: string) =>
    call<{ token: string; expires: string; name: string; role: string }>('/auth/sign-in', 'POST', { email, password }),
  board: (date: string) => call<Board>(`/staff/board?date=${date}`),
  staffBook: (booking: NewBooking) => call<Ticket>('/staff/bookings', 'POST', booking),
  setStatus: (b: BoardBooking, status: Status) =>
    call<BoardBooking>(`/staff/bookings/${b.id}/status`, 'PUT', { status, version: b.version }),
  setNotes: (b: BoardBooking, notes: string) =>
    call<BoardBooking>(`/staff/bookings/${b.id}/notes`, 'PUT', { notes, version: b.version }),
  move: (b: BoardBooking, date: string, start: string, benchId: number | null) =>
    call<BoardBooking>(`/staff/bookings/${b.id}/time`, 'PUT', { date, start, benchId, version: b.version }),
  allServices: () => call<EditableService[]>('/staff/services'),
  changeService: (id: number, price: number, active: boolean) =>
    call<EditableService>(`/staff/services/${id}`, 'PUT', { price, active }),
}
