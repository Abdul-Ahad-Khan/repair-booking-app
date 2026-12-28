import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Container from '@mui/material/Container'
import Skeleton from '@mui/material/Skeleton'
import Typography from '@mui/material/Typography'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { api, ApiError } from '../lib/api'
import { duration, endTime, longDay, money, openDay } from '../lib/dates'
import { useLive } from '../lib/live'
import type { Day } from '../lib/types'
import { Choice, dayKey, DayPicker, TimePicker } from '../parts/choices'
import { checkContact, ContactFields, noContact, type Contact } from '../parts/ContactFields'
import { JobTag, TagLine } from '../parts/JobTag'
import { LiveDot } from '../parts/LiveDot'

export function BookPage() {
  const queries = useQueryClient()
  const navigate = useNavigate()
  const shop = useQuery({ queryKey: ['shop'], queryFn: api.shop })
  const services = useQuery({ queryKey: ['services'], queryFn: api.services })

  const [serviceId, setServiceId] = useState<number | null>(null)
  const [pickedDay, setPickedDay] = useState<string | null>(null)
  const [time, setTime] = useState<string | null>(null)
  const [lostTime, setLostTime] = useState<string | null>(null)
  const [contact, setContact] = useState<Contact>(noContact)
  const [errors, setErrors] = useState<Partial<Contact>>({})
  const [missing, setMissing] = useState<string | null>(null)
  const timeRef = useRef<HTMLDivElement>(null)

  const date = pickedDay ?? (shop.data ? openDay(shop.data.today, shop.data.closedOn) : null)
  const service = services.data?.find((s) => s.id === serviceId)

  const refresh = () => queries.invalidateQueries({ queryKey: ['day', date] })
  const live = useLive(date, (c) => c.invoke('WatchDay', date), { dayChanged: refresh }, refresh)

  // Someone else can take the time you picked while you type your name.
  const day = useQuery<Day>({
    queryKey: dayKey(date ?? '', serviceId ?? 0),
    queryFn: () => api.day(date!, serviceId!),
    enabled: !!date && !!serviceId,
  })
  const booking = useMutation({
    mutationFn: () => api.book({ serviceId: serviceId!, date: date!, start: time!, ...contact }),
    onSuccess: (ticket) => {
      queries.setQueryData(['ticket', ticket.code], ticket)
      navigate(`/ticket/${ticket.code}`, { state: { fresh: true } })
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === 'slot-taken') {
        setLostTime(time)
        setTime(null)
        refresh()
      } else if (error instanceof ApiError) {
        setErrors(error.fields)
      }
    },
  })
  useEffect(() => {
    if (!time || !day.data || booking.isPending || booking.isSuccess) return
    if (day.data.times.find((t) => t.start === time)?.freeBenches) return
    setLostTime(time)
    setTime(null)
  }, [day.data, time, booking.isPending, booking.isSuccess])

  const pickService = (id: number) => { setServiceId(id); setTime(null); setLostTime(null); setMissing(null) }
  const pickDay = (next: string) => { setPickedDay(next); setTime(null); setLostTime(null) }
  const pickTime = (next: string) => { setTime(next); setLostTime(null); setMissing(null); booking.reset() }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const wrong = checkContact(contact)
    setErrors(wrong)
    const gap = !service ? 'Choose what the bike needs first.' : !time ? 'Pick a time first.' : null
    setMissing(gap)
    if (gap) timeRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    if (gap || Object.keys(wrong).length) return
    booking.mutate()
  }

  const failed = shop.error ?? services.error
  const otherError = booking.error instanceof ApiError && booking.error.code !== 'slot-taken' && !Object.keys(booking.error.fields).length
    ? booking.error.message : null

  return (
    <Container maxWidth="lg" component="form" noValidate onSubmit={submit} sx={{ py: { xs: 3, md: 5 } }}>
      {failed && <Alert severity="error" sx={{ mb: 3 }} action={<Button color="inherit" onClick={() => { shop.refetch(); services.refetch() }}>Try again</Button>}>{failed.message}</Alert>}

      <Box sx={{ display: 'grid', gridTemplateColumns: { md: 'minmax(0, 1fr) 320px' }, gap: { xs: 4, md: 7 }, alignItems: 'start' }}>
        <Box sx={{ display: 'grid', gap: { xs: 4, md: 5 }, minWidth: 0 }}>
          <Box>
            <Typography variant="h1" sx={{ maxWidth: '18ch' }}>Get your bike back on the road.</Typography>
            <Typography sx={{ mt: 1.5, maxWidth: '52ch', fontSize: '1.1rem' }}>
              Pick a job and a time. A mechanic and a bench are yours from that minute, so you don't queue.
            </Typography>
          </Box>
          <Step title="What does it need?">
            <Box role="radiogroup" aria-label="Service" sx={{ display: 'grid', gridTemplateColumns: { sm: '1fr 1fr' }, gap: 1 }}>
              {services.data?.map((s) => (
                <Choice key={s.id} name="service" checked={s.id === serviceId} onPick={() => pickService(s.id)}
                  label={`${s.name}, ${money(s.price)}, ${duration(s.minutes)}`}>
                  <Box sx={{ p: 1.75, display: 'grid', gridTemplateColumns: '1fr auto', columnGap: 2, rowGap: 0.5 }}>
                    <Typography variant="h3" component="span">{s.name}</Typography>
                    <Typography variant="h3" component="span" sx={{ textAlign: 'right' }}>{money(s.price)}</Typography>
                    <Box sx={{ fontSize: '.95rem', opacity: 0.85 }}>{s.description}</Box>
                    <Box sx={{ fontSize: '.95rem', opacity: 0.85, textAlign: 'right', whiteSpace: 'nowrap' }}>{duration(s.minutes)}</Box>
                  </Box>
                </Choice>
              )) ?? Array.from({ length: 6 }, (_, i) => <Skeleton key={i} variant="rounded" height={92} />)}
            </Box>
          </Step>

          <Step title="When can you bring it in?" aside={<LiveDot state={live} />}>
            {shop.data && date && <DayPicker shop={shop.data} value={date} onPick={pickDay} />}
            <Box ref={timeRef} sx={{ mt: 2.5 }} aria-live="polite">
              {lostTime && <Alert severity="warning" sx={{ mb: 2 }}>{lostTime} was just taken. Please pick another time.</Alert>}
              {missing && <Alert severity="info" sx={{ mb: 2 }}>{missing}</Alert>}
              {service && shop.data && date
                ? <TimePicker shop={shop.data} date={date} serviceId={service.id} value={time} onPick={pickTime} onDay={pickDay} />
                : <Typography color="text.secondary">Choose a job above to see the free times.</Typography>}
            </Box>
          </Step>

          <Step title="Who is it for?">
            <ContactFields value={contact} errors={errors} onChange={(next) => { setContact(next); setErrors({}) }} />
          </Step>
        </Box>

        <Box sx={{ position: { md: 'sticky' }, top: 16 }}>
          <JobTag footer={
            <>
              {otherError && <Alert severity="error" sx={{ mb: 2 }}>{otherError}</Alert>}
              <Button type="submit" variant="contained" size="large" fullWidth disabled={booking.isPending} sx={{ py: 1.5, fontSize: '1.1rem' }}>
                {booking.isPending ? 'Booking…' : 'Book this repair'}
              </Button>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 1.25 }}>You pay when you collect the bike. Cancel online up to the start time.</Typography>
            </>
          }>
            <Typography variant="h2" component="h2" sx={{ textAlign: 'center', mb: 1 }}>Job tag</Typography>
            <Box component="dl" sx={{ m: 0 }}>
              <TagLine label="Job" value={service?.name} />
              <TagLine label="Day" value={date && service ? longDay(date) : undefined} />
              <TagLine label="Time" value={time && service ? `${time} to ${endTime(time, service.minutes)}` : undefined} />
              <TagLine label="Bike" value={contact.bike.trim() || undefined} empty="not filled in yet" />
            </Box>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', mt: 1.5, minHeight: 44 }}>
              <span>To pay</span>
              <Typography component="span" sx={{ fontFamily: '"Barlow Condensed"', fontWeight: 700, fontSize: '2.4rem', lineHeight: 1 }}>
                {service ? money(service.price) : '–'}
              </Typography>
            </Box>
          </JobTag>
        </Box>
      </Box>
    </Container>
  )
}

function Step({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <Box component="section">
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 2, mb: 1.75 }}>
        <Typography variant="h2">{title}</Typography>
        {aside}
      </Box>
      {children}
    </Box>
  )
}
