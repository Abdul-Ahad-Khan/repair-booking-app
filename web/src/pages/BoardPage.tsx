import Add from '@mui/icons-material/Add'
import ChevronLeft from '@mui/icons-material/ChevronLeft'
import ChevronRight from '@mui/icons-material/ChevronRight'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import Container from '@mui/material/Container'
import Drawer from '@mui/material/Drawer'
import IconButton from '@mui/material/IconButton'
import Skeleton from '@mui/material/Skeleton'
import Snackbar from '@mui/material/Snackbar'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { api } from '../lib/api'
import { addDays, endTime, isClosed, longDay, openDay, shopClock, toMinutes, toTime } from '../lib/dates'
import { useLive } from '../lib/live'
import { useSession } from '../lib/session'
import type { Board, BoardBooking, BoardChange, Status } from '../lib/types'
import { BookingPanel } from '../parts/BookingPanel'
import { LiveDot } from '../parts/LiveDot'
import { WalkInDialog } from '../parts/WalkInDialog'
import { colours, statusLook } from '../theme'

const ROW = 48 // height of half an hour, in pixels

export default function BoardPage() {
  const queries = useQueryClient()
  const { staff } = useSession()
  const roomy = useMediaQuery('(min-width:1180px)')
  const grid = useMediaQuery('(min-width:760px)')

  const shop = useQuery({ queryKey: ['shop'], queryFn: api.shop })
  const [picked, setPicked] = useState<string | null>(null)
  const [openId, setOpenId] = useState<number | null>(null)
  const [walkIn, setWalkIn] = useState<{ start: string; benchId: number } | null>(null)
  const [news, setNews] = useState<{ id: number; text: string } | null>(null)
  const [flash, setFlash] = useState<number | null>(null)
  const mine = useRef(new Set<number>())

  const date = picked ?? (shop.data ? openDay(shop.data.today, shop.data.closedOn) : null)
  const board = useQuery({ queryKey: ['staff', 'board', date], queryFn: () => api.board(date!), enabled: !!date })

  const refresh = () => {
    queries.invalidateQueries({ queryKey: ['staff', 'board'] })
    queries.invalidateQueries({ queryKey: ['day'] })
  }
  const live = useLive('board', (c) => c.invoke('WatchBoard'), {
    boardChanged: (change: BoardChange) => {
      refresh()
      setFlash(change.bookingId)
      // Say what others did. You already know what you did yourself.
      if (mine.current.delete(change.bookingId) || change.kind === 'notes') return
      setNews({ id: Date.now(), text: change.date === date ? change.message : `${change.message} (${longDay(change.date)})` })
    },
  }, refresh, staff?.token)

  useEffect(() => {
    if (flash === null) return
    const timer = setTimeout(() => setFlash(null), 2500)
    return () => clearTimeout(timer)
  }, [flash])

  const go = (to: string | null) => { setPicked(to); setOpenId(null) }
  const step = (by: number) => {
    let next = addDays(date!, by)
    while (isClosed(next, shop.data!.closedOn)) next = addDays(next, by)
    go(next)
  }

  const open = board.data?.bookings.find((b) => b.id === openId) ?? null
  const panel = open && shop.data && board.data && (
    <BookingPanel key={open.id} booking={open} shop={shop.data} benches={board.data.benches}
      onClose={() => setOpenId(null)} onMine={() => mine.current.add(open.id)}
      onChanged={(b) => { refresh(); if (b.date !== date) go(b.date); setOpenId(b.id) }} />
  )

  return (
    <Container maxWidth="xl" sx={{ py: { xs: 2, md: 3 } }}>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 1, rowGap: 1, mb: 2 }}>
        <Typography variant="h1" sx={{ fontSize: { xs: '1.9rem', md: '2.5rem' }, mr: 1 }}>{date ? longDay(date) : ' '}</Typography>
        <Box sx={{ display: 'flex', alignItems: 'center', ml: { xs: -1, sm: 0 } }}>
          <IconButton aria-label="Previous day" disabled={!shop.data} onClick={() => step(-1)}><ChevronLeft /></IconButton>
          <Button variant="outlined" size="small" onClick={() => go(null)} disabled={!picked}>Today</Button>
          <IconButton aria-label="Next day" disabled={!shop.data} onClick={() => step(1)}><ChevronRight /></IconButton>
        </Box>
        <Box sx={{ ml: 'auto' }}><LiveDot state={live} /></Box>
      </Box>

      {board.error && <Alert severity="error" sx={{ mb: 2 }} action={<Button color="inherit" onClick={() => board.refetch()}>Try again</Button>}>{board.error.message}</Alert>}
      {!board.data && !board.error && <Skeleton variant="rounded" height={560} />}

      {board.data && shop.data && (
        <>
          <Counts bookings={board.data.bookings} />
          <Box sx={{ display: 'grid', gridTemplateColumns: roomy && panel ? 'minmax(0, 1fr) 380px' : 'minmax(0, 1fr)', gap: 3, alignItems: 'start' }}>
            {grid
              ? <DayGrid board={board.data} today={shop.data.today} timeZone={shop.data.timeZone} openId={openId} flash={flash} onOpen={setOpenId} onEmpty={setWalkIn} />
              : <DayList board={board.data} openId={openId} flash={flash} onOpen={setOpenId} />}
            {roomy && panel && (
              <Box component="aside" aria-label="Booking" sx={{ position: 'sticky', top: 16, bgcolor: '#fff', border: 1, borderColor: 'divider', borderRadius: 1 }}>{panel}</Box>
            )}
          </Box>
          {!roomy && (
            <Drawer anchor="right" open={!!panel} onClose={() => setOpenId(null)} slotProps={{ paper: { sx: { width: 'min(420px, 100vw)' } } }}>{panel}</Drawer>
          )}
          {walkIn && (
            <WalkInDialog date={board.data.date} start={walkIn.start} bench={board.data.benches.find((b) => b.id === walkIn.benchId)!}
              onClose={() => setWalkIn(null)} onDone={() => { setWalkIn(null); refresh() }} />
          )}
        </>
      )}

      <Snackbar key={news?.id} open={!!news} autoHideDuration={5000} onClose={(_, why) => why !== 'clickaway' && setNews(null)} message={news?.text}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        slotProps={{ content: { sx: { bgcolor: colours.frame, fontSize: '1rem', borderLeft: `5px solid ${colours.tag}` } } }} />
    </Container>
  )
}

function Counts({ bookings }: { bookings: BoardBooking[] }) {
  const shown: Status[] = ['Booked', 'InWorkshop', 'Ready', 'Collected']
  return (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 3, rowGap: 0.5, mb: 2 }}>
      {shown.map((status) => (
        <Box key={status} sx={{ display: 'flex', alignItems: 'center', gap: 0.9 }}>
          <Box sx={{ width: 12, height: 12, borderRadius: '3px', bgcolor: statusLook[status].bar }} />
          <span><b>{bookings.filter((b) => b.status === status).length}</b> {statusLook[status].label.toLowerCase()}</span>
        </Box>
      ))}
    </Box>
  )
}

interface CardProps { booking: BoardBooking; selected: boolean; flashing: boolean; onOpen: (id: number) => void }

function BookingCard({ booking: b, selected, flashing, onOpen }: CardProps) {
  const look = statusLook[b.status]
  const short = b.minutes <= 30
  return (
    <ButtonBase onClick={() => onOpen(b.id)} aria-pressed={selected}
      aria-label={`${b.start}, ${b.service}, ${b.bike}, ${look.label}`}
      sx={{
        width: '100%', height: '100%', font: 'inherit', display: 'flex', flexDirection: 'column', alignItems: 'stretch', justifyContent: 'flex-start', textAlign: 'left', overflow: 'hidden', px: 1.25, py: short ? 0.25 : 0.75, borderRadius: '5px',
        bgcolor: look.fill, color: look.text, borderLeft: `5px solid ${look.bar}`,
        boxShadow: selected ? `0 0 0 2px ${look.bar}` : 'none',
        '@keyframes arrive': { from: { backgroundColor: colours.tag }, to: { backgroundColor: look.fill } },
        animation: flashing ? 'arrive 2.2s ease-out' : 'none',
        '&:hover': { filter: 'brightness(.975)' },
      }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1, fontSize: '.95rem', lineHeight: '20px' }}>
        <Box sx={{ fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{b.service}</Box>
        <Box sx={{ fontSize: '.85rem', whiteSpace: 'nowrap', pt: '1px' }}>{b.start}</Box>
      </Box>
      <Box sx={{ fontSize: '.9rem', lineHeight: '19px', flexShrink: 0, color: colours.ink, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{b.bike}</Box>
      {b.minutes >= 60 && <Box sx={{ fontSize: '.85rem', mt: 0.4 }}>{look.label}</Box>}
      {b.minutes >= 90 && b.problem && (
        <Box sx={{ fontSize: '.88rem', mt: 0.6, color: colours.quiet, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', lineHeight: 1.3 }}>{b.problem}</Box>
      )}
    </ButtonBase>
  )
}

function DayGrid({ board, today, timeZone, openId, flash, onOpen, onEmpty }: {
  board: Board; today: string; timeZone: string; openId: number | null; flash: number | null
  onOpen: (id: number) => void; onEmpty: (at: { start: string; benchId: number }) => void
}) {
  const [now, setNow] = useState(() => shopClock(new Date(), timeZone))
  useEffect(() => {
    const timer = setInterval(() => setNow(shopClock(new Date(), timeZone)), 30_000)
    return () => clearInterval(timer)
  }, [timeZone])

  const from = toMinutes(board.opens)
  const slots = Array.from({ length: (toMinutes(board.closes) - from) / 30 }, (_, i) => toTime(from + i * 30))
  const active = board.bookings.filter((b) => b.status !== 'Cancelled')
  const past = (slot: string) => board.date < today || (board.date === today && slot <= now)
  const nowAt = board.date === today && now >= board.opens && now < board.closes ? ((toMinutes(now) - from) / 30) * ROW : null

  return (
    <Box sx={{ bgcolor: '#fff', border: 1, borderColor: 'divider', borderRadius: 1, overflow: 'hidden' }}>
      <Box sx={{ display: 'grid', gridTemplateColumns: `64px repeat(${board.benches.length}, minmax(0, 1fr))`, borderBottom: 1, borderColor: 'divider' }}>
        <span />
        {board.benches.map((bench) => (
          <Box key={bench.id} sx={{ px: 1.5, py: 1, borderLeft: 1, borderColor: 'divider' }}>
            <Typography variant="h3" component="h2">{bench.mechanic} <Box component="span" sx={{ fontFamily: 'Barlow', fontWeight: 400, fontSize: '.9rem', color: 'text.secondary' }}>{bench.name}</Box></Typography>
          </Box>
        ))}
      </Box>
      <Box sx={{ position: 'relative', display: 'grid', gridTemplateColumns: `64px repeat(${board.benches.length}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${slots.length}, ${ROW}px)` }}>
        {slots.map((slot, row) => (
          <Box key={slot} sx={{ gridColumn: 1, gridRow: row + 1, textAlign: 'right', pr: 1.25, pt: 0.5, fontSize: '.85rem', color: 'text.secondary', visibility: slot.endsWith('00') && !(nowAt !== null && Math.abs(nowAt - row * ROW - 12) < 24) ? 'visible' : 'hidden' }}>{slot}</Box>
        ))}
        {board.benches.map((bench, col) => slots.map((slot, row) => (
          <Box key={`${bench.id} ${slot}`} sx={{ gridColumn: col + 2, gridRow: row + 1, borderLeft: 1, borderTop: row ? 1 : 0, borderColor: slot.endsWith('00') || !row ? 'divider' : '#EDF0EE', borderLeftColor: 'divider', bgcolor: past(slot) ? '#FAFBFA' : 'transparent' }}>
            {!past(slot) && !active.some((b) => b.benchId === bench.id && b.start <= slot && slot < endTime(b.start, b.minutes)) && (
              <ButtonBase aria-label={`Add a booking for ${bench.mechanic} at ${slot}`} onClick={() => onEmpty({ start: slot, benchId: bench.id })}
                sx={{ width: '100%', height: '100%', color: 'primary.main', gap: 0.5, opacity: 0, '&:hover, &:focus-visible': { opacity: 1, bgcolor: colours.frameSoft }, '@media (hover: none)': { opacity: 0.3 } }}>
                <Add fontSize="small" />{slot}
              </ButtonBase>
            )}
          </Box>
        )))}
        {active.map((b) => (
          <Box key={b.id} sx={{ gridColumn: board.benches.findIndex((x) => x.id === b.benchId) + 2, gridRow: `${(toMinutes(b.start) - from) / 30 + 1} / span ${b.minutes / 30}`, p: '2px 4px 2px 5px', minWidth: 0, zIndex: 1 }}>
            <BookingCard booking={b} selected={b.id === openId} flashing={b.id === flash} onOpen={onOpen} />
          </Box>
        ))}
        {nowAt !== null && (
          <Box aria-hidden sx={{ position: 'absolute', left: 0, right: 0, top: nowAt, height: 0, borderTop: '2px solid #B3423A', pointerEvents: 'none' }}>
            <Box sx={{ position: 'absolute', left: 6, top: -11, bgcolor: '#B3423A', color: '#fff', fontSize: '.8rem', fontWeight: 600, px: 0.75, borderRadius: '4px', lineHeight: '20px' }}>{now}</Box>
          </Box>
        )}
      </Box>
    </Box>
  )
}

/** On a phone: the same bookings, in order of time. */
function DayList({ board, openId, flash, onOpen }: { board: Board; openId: number | null; flash: number | null; onOpen: (id: number) => void }) {
  const active = board.bookings.filter((b) => b.status !== 'Cancelled')
  if (!active.length) return <Typography>Nothing booked on this day yet.</Typography>
  return (
    <Box component="ul" sx={{ listStyle: 'none', p: 0, m: 0, display: 'grid', gap: 1 }}>
      {active.map((b) => (
        <Box component="li" key={b.id} sx={{ display: 'grid', gridTemplateColumns: '1fr', bgcolor: '#fff' }}>
          <BookingCard booking={{ ...b, minutes: Math.max(b.minutes, 60) }} selected={b.id === openId} flashing={b.id === flash} onOpen={onOpen} />
        </Box>
      ))}
    </Box>
  )
}
