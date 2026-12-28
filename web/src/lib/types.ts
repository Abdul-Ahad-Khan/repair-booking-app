export type Status = 'Booked' | 'InWorkshop' | 'Ready' | 'Collected' | 'Cancelled'

export interface ShopInfo {
  name: string
  timeZone: string
  today: string
  lastDay: string
  closedOn: number[]
}

export interface Service {
  id: number
  name: string
  description: string
  minutes: number
  price: number
}

export interface EditableService extends Service {
  active: boolean
}

export interface Day {
  date: string
  open: boolean
  times: { start: string; freeBenches: number }[]
}

export interface Ticket {
  code: string
  service: string
  bike: string
  price: number
  minutes: number
  date: string
  start: string
  status: Status
  canCancel: boolean
  steps: { at: string; what: string }[]
}

export interface BoardBooking {
  id: number
  code: string
  version: number
  benchId: number
  serviceId: number
  service: string
  price: number
  minutes: number
  date: string
  start: string
  status: Status
  customerName: string
  phone: string
  bike: string
  problem: string
  staffNotes: string
  events: { at: string; what: string; by: string }[]
}

export interface Bench {
  id: number
  name: string
  mechanic: string
}

export interface Board {
  date: string
  open: boolean
  opens: string
  closes: string
  benches: Bench[]
  bookings: BoardBooking[]
}

export interface NewBooking {
  serviceId: number
  date: string
  start: string
  customerName: string
  phone: string
  bike: string
  problem: string
  benchId?: number
}

export interface BoardChange {
  kind: 'created' | 'moved' | 'status' | 'notes'
  bookingId: number
  date: string
  message: string
}
