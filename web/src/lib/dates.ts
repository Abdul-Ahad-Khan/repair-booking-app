// The API sends plain shop dates ("2026-12-28") and times ("14:30"). They are
// handled as text and as UTC dates, so the visitor's own time zone can't shift them.

const asDate = (day: string) => new Date(`${day}T00:00:00Z`)
const show = (options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' })
  return (day: string) => format.format(asDate(day))
}

export const longDay = show({ weekday: 'long', day: 'numeric', month: 'long' })
export const shortDay = show({ weekday: 'short', day: 'numeric', month: 'short' })
export const dayMonth = show({ day: 'numeric', month: 'short' })
export const weekday = show({ weekday: 'short' })
export const dayNumber = show({ day: 'numeric' })
export const month = show({ month: 'short' })

export const addDays = (day: string, count: number) => {
  const date = asDate(day)
  date.setUTCDate(date.getUTCDate() + count)
  return date.toISOString().slice(0, 10)
}

export const isClosed = (day: string, closedOn: number[]) => closedOn.includes(asDate(day).getUTCDay())

/** The day itself, or the next one the shop is open. */
export const openDay = (day: string, closedOn: number[]) => {
  let next = day
  while (isClosed(next, closedOn)) next = addDays(next, 1)
  return next
}

export const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))
export const toTime = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
export const endTime = (start: string, minutes: number) => toTime(toMinutes(start) + minutes)

/** A moment in time, shown on the shop's clock. */
export const shopClock = (moment: string | Date, timeZone: string) =>
  new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone }).format(new Date(moment))
export const shopDate = (moment: string | Date, timeZone: string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(moment))

export const money = (amount: number) =>
  new Intl.NumberFormat('en-GB', {
    style: 'currency', currency: 'GBP', minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
  }).format(amount)

export const duration = (minutes: number) =>
  minutes < 60 ? `${minutes} min` : minutes % 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes / 60} h`
