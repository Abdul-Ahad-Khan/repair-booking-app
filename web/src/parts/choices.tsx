import ChevronLeft from '@mui/icons-material/ChevronLeft'
import ChevronRight from '@mui/icons-material/ChevronRight'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import Skeleton from '@mui/material/Skeleton'
import Typography from '@mui/material/Typography'
import { useQuery } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { api } from '../lib/api'
import { addDays, dayNumber, isClosed, longDay, month, openDay, weekday } from '../lib/dates'
import type { ShopInfo } from '../lib/types'
import { colours } from '../theme'

/** A real radio button under a styled label, so keyboards and screen readers just work. */
export function Choice({ name, checked, disabled, onPick, label, children }: {
  name: string; checked: boolean; disabled?: boolean; onPick: () => void; label: string; children: ReactNode
}) {
  return (
    <Box component="label" sx={{
      position: 'relative', display: 'block', borderRadius: 1, border: '1px solid', cursor: disabled ? 'default' : 'pointer',
      borderColor: checked ? colours.frame : colours.line,
      bgcolor: checked ? colours.frame : disabled ? 'transparent' : '#fff',
      color: checked ? '#fff' : disabled ? '#7B8780' : 'inherit',
      transition: 'background-color .12s, border-color .12s',
      '&:hover': disabled ? {} : { borderColor: colours.frame },
      '&:has(input:focus-visible)': { outline: `3px solid ${colours.tagDark}`, outlineOffset: 2 },
    }}>
      <Box component="input" type="radio" name={name} checked={checked} disabled={disabled} onChange={onPick} aria-label={label}
        sx={{ position: 'absolute', inset: 0, zIndex: 1, opacity: 0, m: 0, width: '100%', height: '100%', cursor: 'inherit' }} />
      {children}
    </Box>
  )
}

export function DayPicker({ shop, value, onPick }: { shop: ShopInfo; value: string; onPick: (day: string) => void }) {
  const weeksAhead = Math.floor((Date.parse(value) - Date.parse(shop.today)) / 86_400_000 / 7)
  const [week, setWeek] = useState(Math.max(0, weeksAhead))
  const days = Array.from({ length: 7 }, (_, i) => addDays(shop.today, week * 7 + i))

  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
      <IconButton aria-label="Earlier days" disabled={week === 0} onClick={() => setWeek(week - 1)} sx={{ ml: -1, px: 0.5 }}><ChevronLeft /></IconButton>
      <Box role="radiogroup" aria-label="Day" sx={{ flex: 1, display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: { xs: 0.5, sm: 1 } }}>
        {days.map((day) => {
          const closed = isClosed(day, shop.closedOn) || day > shop.lastDay
          return (
            <Choice key={day} name="day" checked={day === value} disabled={closed} onPick={() => onPick(day)} label={longDay(day)}>
              <Box sx={{ textAlign: 'center', py: 1, lineHeight: 1.2 }}>
                <Box sx={{ fontSize: '.85rem' }}>{weekday(day)}</Box>
                <Box sx={{ fontFamily: '"Barlow Condensed"', fontWeight: 600, fontSize: '1.5rem' }}>{dayNumber(day)}</Box>
                <Box sx={{ fontSize: '.8rem' }}>{closed ? 'Closed' : month(day)}</Box>
              </Box>
            </Choice>
          )
        })}
      </Box>
      <IconButton aria-label="Later days" disabled={addDays(shop.today, week * 7 + 7) > shop.lastDay} onClick={() => setWeek(week + 1)} sx={{ mr: -1, px: 0.5 }}><ChevronRight /></IconButton>
    </Box>
  )
}

export const dayKey = (date: string, serviceId: number) => ['day', date, serviceId]

export function TimePicker({ shop, date, serviceId, value, onPick, onDay }: {
  shop: ShopInfo; date: string; serviceId: number; value: string | null
  onPick: (time: string) => void; onDay: (day: string) => void
}) {
  const day = useQuery({ queryKey: dayKey(date, serviceId), queryFn: () => api.day(date, serviceId) })

  if (day.isPending) return <Skeleton variant="rounded" height={120} />
  if (day.isError) return <Typography color="error">{day.error.message}</Typography>

  const times = day.data.times
  const next = openDay(addDays(date, 1), shop.closedOn)
  if (!times.some((t) => t.freeBenches > 0)) {
    return (
      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 2 }}>
        <Typography>No times left on {longDay(date)} for this job.</Typography>
        {next <= shop.lastDay && <Button variant="outlined" onClick={() => onDay(next)}>Try {longDay(next)}</Button>}
      </Box>
    )
  }

  const parts = [
    { name: 'Morning', times: times.filter((t) => t.start < '12:00') },
    { name: 'Afternoon', times: times.filter((t) => t.start >= '12:00') },
  ].filter((p) => p.times.length > 0)

  return (
    <Box role="radiogroup" aria-label="Time" sx={{ display: 'grid', gap: 1.5 }}>
      {parts.map((part) => (
        <Box key={part.name}>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 0.75 }}>{part.name}</Typography>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(3, 1fr)', sm: 'repeat(5, 1fr)' }, gap: 1 }}>
            {part.times.map(({ start, freeBenches }) => {
              const note = freeBenches === 0 ? 'Taken' : freeBenches === 1 ? 'Last one' : 'Free'
              return (
                <Choice key={start} name="time" checked={value === start} disabled={freeBenches === 0} onPick={() => onPick(start)} label={`${start}, ${note.toLowerCase()}`}>
                  <Box sx={{ textAlign: 'center', py: 0.75, lineHeight: 1.25 }}>
                    <Box sx={{ fontWeight: 600, fontSize: '1.05rem', textDecoration: freeBenches ? 'none' : 'line-through' }}>{start}</Box>
                    <Box sx={{ fontSize: '.8rem', color: value !== start && freeBenches === 1 ? '#8A5200' : 'inherit' }}>{note}</Box>
                  </Box>
                </Choice>
              )
            })}
          </Box>
        </Box>
      ))}
    </Box>
  )
}
