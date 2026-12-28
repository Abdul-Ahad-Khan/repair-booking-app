import Check from '@mui/icons-material/Check'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Container from '@mui/material/Container'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import Skeleton from '@mui/material/Skeleton'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { api, ApiError } from '../lib/api'
import { endTime, longDay, money, shopClock, shopDate } from '../lib/dates'
import { useLive } from '../lib/live'
import type { Status, Ticket } from '../lib/types'
import { JobTag, TagLine } from '../parts/JobTag'
import { LiveDot } from '../parts/LiveDot'
import { colours } from '../theme'

const headline: Record<Status, string> = {
  Booked: "You're booked in.",
  InWorkshop: "It's on the workbench.",
  Ready: "It's ready. Come and get it.",
  Collected: 'All done. Ride safe.',
  Cancelled: 'This booking is cancelled.',
}
const order: Status[] = ['Booked', 'InWorkshop', 'Ready', 'Collected']
const stepText: Record<string, { name: string; event: string }> = {
  Booked: { name: 'Booked', event: 'Booked' },
  InWorkshop: { name: 'On the workbench', event: 'On the workbench' },
  Ready: { name: 'Ready to collect', event: 'Ready to collect' },
  Collected: { name: 'Collected', event: 'Collected' },
}

export function TicketPage() {
  const { code } = useParams()
  return code ? <TicketView code={code} /> : <FindTicket />
}

function FindTicket() {
  const [code, setCode] = useState('')
  const navigate = useNavigate()
  const go = (event: FormEvent) => {
    event.preventDefault()
    if (code.trim()) navigate(`/ticket/${encodeURIComponent(code.trim().toUpperCase())}`)
  }
  return (
    <Container maxWidth="lg" sx={{ py: { xs: 4, md: 7 } }}>
      <Typography variant="h1">Where's my bike?</Typography>
      <Typography sx={{ my: 2, maxWidth: '48ch' }}>Type the code from your job tag. It looks like K7M2-9QXT.</Typography>
      <Box component="form" onSubmit={go} sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, maxWidth: 460 }}>
        <TextField label="Code" value={code} onChange={(e) => setCode(e.target.value)} autoFocus sx={{ flex: '1 1 220px' }}
          slotProps={{ htmlInput: { maxLength: 12, autoCapitalize: 'characters', autoComplete: 'off', spellCheck: false } }} />
        <Button type="submit" variant="contained" size="large" sx={{ minHeight: 56 }}>Find my bike</Button>
      </Box>
    </Container>
  )
}

function TicketView({ code }: { code: string }) {
  const queries = useQueryClient()
  const fresh = !!(useLocation().state as { fresh?: boolean } | null)?.fresh
  const [asking, setAsking] = useState(false)
  const shop = useQuery({ queryKey: ['shop'], queryFn: api.shop })
  const ticket = useQuery({ queryKey: ['ticket', code], queryFn: () => api.ticket(code) })
  const refresh = () => queries.invalidateQueries({ queryKey: ['ticket', code] })
  const live = useLive(ticket.data?.code ?? null, (c) => c.invoke('WatchBooking', ticket.data!.code), { bookingChanged: refresh }, refresh)
  const cancel = useMutation({
    mutationFn: () => api.cancel(code),
    onSuccess: (next) => { queries.setQueryData(['ticket', code], next); setAsking(false) },
    onError: () => { setAsking(false); refresh() },
  })

  if (ticket.isPending || !shop.data) {
    return <Container maxWidth="lg" sx={{ py: 6 }}><Skeleton variant="rounded" height={320} /></Container>
  }
  if (ticket.isError) {
    const unknown = ticket.error instanceof ApiError && ticket.error.status === 404
    return (
      <Container maxWidth="lg" sx={{ py: { xs: 4, md: 7 } }}>
        <Typography variant="h1">{unknown ? "We can't find that code." : "That didn't work."}</Typography>
        <Typography sx={{ my: 2 }}>{unknown ? 'Check the letters on your job tag and try again.' : ticket.error.message}</Typography>
        <Button component={Link} to="/ticket" variant="contained">Try another code</Button>
      </Container>
    )
  }

  const t = ticket.data
  return (
    <Container maxWidth="lg" sx={{ py: { xs: 4, md: 6 } }}>
      <Box sx={{ display: 'grid', gridTemplateColumns: { md: 'minmax(0, 1fr) 340px' }, gap: { xs: 4, md: 8 }, alignItems: 'start' }}>
        <Box>
          <Typography variant="h1" aria-live="polite">{headline[t.status]}</Typography>
          <Typography sx={{ mt: 1.5, fontSize: '1.1rem', maxWidth: '50ch' }}>
            {t.status === 'Booked' && `Bring it in on ${longDay(t.date)} at ${t.start}.`}
            {t.status === 'InWorkshop' && `A mechanic is working on it now. It's due to be finished around ${endTime(t.start, t.minutes)}.`}
            {t.status === 'Ready' && `Please bring ${money(t.price)} when you collect it.`}
            {t.status === 'Collected' && 'Thanks for bringing it in.'}
            {t.status === 'Cancelled' && 'The time has gone back to other customers.'}
          </Typography>
          {fresh && t.status === 'Booked' && (
            <Alert severity="success" sx={{ mt: 2.5, maxWidth: 520 }}>Save this page or write down the code. It's how you follow the repair.</Alert>
          )}
          {cancel.error && <Alert severity="error" sx={{ mt: 2.5 }}>{cancel.error.message}</Alert>}

          {t.status !== 'Cancelled' && <Progress ticket={t} timeZone={shop.data.timeZone} />}

          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, alignItems: 'center', mt: 4 }}>
            {t.canCancel && <Button variant="outlined" color="error" onClick={() => setAsking(true)}>Cancel this booking</Button>}
            {(t.status === 'Cancelled' || t.status === 'Collected') && <Button component={Link} to="/" variant="contained">Book another repair</Button>}
            <LiveDot state={live} />
          </Box>
        </Box>

        <JobTag>
          <Typography component="p" sx={{ fontFamily: '"Barlow Condensed"', fontWeight: 700, fontSize: '2.6rem', lineHeight: 1, textAlign: 'center', letterSpacing: '.03em', mb: 1.5 }}>{t.code}</Typography>
          <Box component="dl" sx={{ m: 0 }}>
            <TagLine label="Job" value={t.service} />
            <TagLine label="Bike" value={t.bike} />
            <TagLine label="Day" value={longDay(t.date)} />
            <TagLine label="Time" value={`${t.start} to ${endTime(t.start, t.minutes)}`} />
            <TagLine label="To pay" value={money(t.price)} />
          </Box>
        </JobTag>
      </Box>

      <Dialog open={asking} onClose={() => setAsking(false)}>
        <DialogTitle>Cancel this booking?</DialogTitle>
        <DialogContent>Your {t.start} on {longDay(t.date)} goes back to other customers straight away.</DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setAsking(false)}>Keep it</Button>
          <Button color="error" variant="contained" disabled={cancel.isPending} onClick={() => cancel.mutate()}>Cancel the booking</Button>
        </DialogActions>
      </Dialog>
    </Container>
  )
}

function Progress({ ticket, timeZone }: { ticket: Ticket; timeZone: string }) {
  const now = order.indexOf(ticket.status)
  return (
    <Box component="ol" sx={{ listStyle: 'none', p: 0, m: 0, mt: 4, maxWidth: 520 }}>
      {order.map((status, i) => {
        const { name, event } = stepText[status]!
        const done = i <= now
        const at = done ? ticket.steps.findLast((s) => s.what === event || (status === 'Booked' && s.what === 'Back to booked'))?.at : undefined
        return (
          <Box component="li" key={status} aria-current={i === now ? 'step' : undefined} sx={{
            display: 'grid', gridTemplateColumns: '28px 1fr auto', gap: 2, pb: i < 3 ? 3 : 0, position: 'relative', color: done ? 'inherit' : 'text.secondary',
            '&::before': i < 3 ? { content: '""', position: 'absolute', left: 13, top: 28, bottom: 0, width: 2, bgcolor: i < now ? colours.frame : colours.line } : {},
          }}>
            <Box sx={{ width: 28, height: 28, borderRadius: '50%', display: 'grid', placeItems: 'center', border: '2px solid', borderColor: done ? colours.frame : colours.line, bgcolor: done ? colours.frame : 'transparent', color: '#fff' }}>
              {done && <Check sx={{ fontSize: 18 }} />}
            </Box>
            <Box sx={{ fontWeight: i === now ? 600 : 400, pt: '2px' }}>{name}</Box>
            {at && <Box sx={{ color: 'text.secondary', pt: '2px' }}>{shopDate(at, timeZone) === ticket.date ? shopClock(at, timeZone) : ''}</Box>}
          </Box>
        )
      })}
    </Box>
  )
}
