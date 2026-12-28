import Close from '@mui/icons-material/Close'
import Phone from '@mui/icons-material/Phone'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import LinkText from '@mui/material/Link'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { api, ApiError } from '../lib/api'
import { dayMonth, endTime, money, shopClock, shopDate, shortDay } from '../lib/dates'
import type { Bench, BoardBooking, ShopInfo, Status } from '../lib/types'
import { statusLook } from '../theme'
import { MoveDialog } from './MoveDialog'

const nextStep: Partial<Record<Status, { to: Status; text: string }>> = {
  Booked: { to: 'InWorkshop', text: 'Start the job' },
  InWorkshop: { to: 'Ready', text: 'Mark as ready' },
  Ready: { to: 'Collected', text: 'Mark as collected' },
}
const undo: Partial<Record<Status, { to: Status; text: string }>> = {
  InWorkshop: { to: 'Booked', text: 'Back to booked' },
  Ready: { to: 'InWorkshop', text: 'Back to the workbench' },
  Collected: { to: 'Ready', text: 'Back to ready' },
}

export function BookingPanel({ booking: b, shop, benches, onClose, onChanged, onMine }: {
  booking: BoardBooking; shop: ShopInfo; benches: Bench[]
  onClose: () => void; onChanged: (b: BoardBooking) => void; onMine: () => void
}) {
  const [notes, setNotes] = useState(b.staffNotes)
  const [moving, setMoving] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const change = useMutation({
    mutationFn: (act: () => Promise<BoardBooking>) => { onMine(); return act() },
    onMutate: () => setProblem(null),
    onSuccess: onChanged,
    onError: (error) => {
      setProblem(error.message)
      if (error instanceof ApiError && error.code === 'changed') onChanged(b)
    },
  })

  const look = statusLook[b.status]
  const next = nextStep[b.status]
  const back = undo[b.status]

  return (
    <Box sx={{ p: 2.5, display: 'grid', gap: 2 }}>
      <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
        <Box sx={{ flex: 1 }}>
          <Typography variant="h2">{b.service}</Typography>
          <Typography>{b.bike}</Typography>
        </Box>
        <IconButton aria-label="Close" onClick={onClose} sx={{ mt: -0.5, mr: -1 }}><Close /></IconButton>
      </Box>

      <Box sx={{ justifySelf: 'start', bgcolor: look.fill, color: look.text, borderLeft: `5px solid ${look.bar}`, px: 1.25, py: 0.4, borderRadius: '4px', fontWeight: 600 }}>{look.label}</Box>

      {problem && <Alert severity="warning" onClose={() => setProblem(null)}>{problem}</Alert>}

      <Box component="dl" sx={{ m: 0, display: 'grid', gridTemplateColumns: '84px 1fr', rowGap: 0.75, '& dt': { color: 'text.secondary' }, '& dd': { m: 0, overflowWrap: 'anywhere' } }}>
        <dt>Time</dt><dd>{shortDay(b.date)}, {b.start} to {endTime(b.start, b.minutes)}</dd>
        <dt>Mechanic</dt><dd>{benches.find((x) => x.id === b.benchId)?.mechanic}</dd>
        <dt>Customer</dt><dd>{b.customerName}</dd>
        <dt>Phone</dt><dd><LinkText href={`tel:${b.phone.replace(/[^0-9+]/g, '')}`} sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}><Phone sx={{ fontSize: 16 }} />{b.phone}</LinkText></dd>
        <dt>To pay</dt><dd>{money(b.price)}</dd>
        <dt>Code</dt><dd>{b.code}</dd>
        {b.problem && <><dt>Problem</dt><dd>{b.problem}</dd></>}
      </Box>

      <Box sx={{ display: 'grid', gap: 1 }}>
        {next && <Button variant="contained" size="large" disabled={change.isPending} onClick={() => change.mutate(() => api.setStatus(b, next.to))}>{next.text}</Button>}
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
          {back && <Button variant="outlined" disabled={change.isPending} onClick={() => change.mutate(() => api.setStatus(b, back.to))}>{back.text}</Button>}
          {b.status === 'Booked' && !cancelling && <>
            <Button variant="outlined" onClick={() => setMoving(true)}>Move</Button>
            <Button variant="outlined" color="error" onClick={() => setCancelling(true)}>Cancel booking</Button>
          </>}
          {b.status === 'Booked' && cancelling && <>
            <Button variant="contained" color="error" disabled={change.isPending} onClick={() => change.mutate(() => api.setStatus(b, 'Cancelled'), { onSuccess: onClose })}>Yes, cancel it</Button>
            <Button onClick={() => setCancelling(false)}>Keep it</Button>
          </>}
        </Box>
      </Box>

      <Box>
        <TextField label="Notes for the workshop" multiline minRows={2} fullWidth value={notes} onChange={(e) => setNotes(e.target.value)} slotProps={{ htmlInput: { maxLength: 1000 } }} />
        {notes.trim() !== b.staffNotes && (
          <Button sx={{ mt: 1 }} variant="outlined" size="small" disabled={change.isPending} onClick={() => change.mutate(() => api.setNotes(b, notes))}>Save notes</Button>
        )}
      </Box>

      <Box>
        <Typography variant="h3" sx={{ mb: 1 }}>History</Typography>
        <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0, display: 'grid', gap: 0.5, fontSize: '.95rem' }}>
          {b.events.map((e, i) => (
            <Box component="li" key={i} sx={{ display: 'grid', gridTemplateColumns: '84px 1fr', color: 'text.secondary' }}>
              <span>{shopDate(e.at, shop.timeZone) === shop.today ? shopClock(e.at, shop.timeZone) : dayMonth(shopDate(e.at, shop.timeZone))}</span>
              <span><Box component="span" sx={{ color: 'text.primary' }}>{e.what}</Box>, {e.by}</span>
            </Box>
          ))}
        </Box>
      </Box>

      {moving && <MoveDialog booking={b} shop={shop} benches={benches} onClose={() => setMoving(false)} onMine={onMine} onDone={(moved) => { setMoving(false); onChanged(moved) }} />}
    </Box>
  )
}
