import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from '../lib/api'
import type { Bench, BoardBooking, ShopInfo } from '../lib/types'
import { DayPicker, TimePicker } from './choices'

export function MoveDialog({ booking, shop, benches, onClose, onDone, onMine }: {
  booking: BoardBooking; shop: ShopInfo; benches: Bench[]
  onClose: () => void; onDone: (b: BoardBooking) => void; onMine: () => void
}) {
  const queries = useQueryClient()
  const [date, setDate] = useState(booking.date < shop.today ? shop.today : booking.date)
  const [time, setTime] = useState<string | null>(null)
  const [benchId, setBenchId] = useState(0)
  const move = useMutation({
    mutationFn: () => { onMine(); return api.move(booking, date, time!, benchId || null) },
    onSuccess: onDone,
    onError: () => { setTime(null); queries.invalidateQueries({ queryKey: ['day'] }) },
  })
  const pickDay = (day: string) => { setDate(day); setTime(null) }

  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>Move {booking.customerName}'s {booking.service.toLowerCase()}</DialogTitle>
      <DialogContent sx={{ display: 'grid', gap: 2.5 }}>
        {move.error && <Alert severity="warning">{move.error.message}</Alert>}
        <DayPicker shop={shop} value={date} onPick={pickDay} />
        <TimePicker shop={shop} date={date} serviceId={booking.serviceId} value={time} onPick={setTime} onDay={pickDay} />
        <TextField select label="Mechanic" value={benchId} onChange={(e) => setBenchId(Number(e.target.value))}>
          <MenuItem value={0}>First one free</MenuItem>
          {benches.map((b) => <MenuItem key={b.id} value={b.id}>{b.mechanic}, {b.name.toLowerCase()}</MenuItem>)}
        </TextField>
        <Box sx={{ color: 'text.secondary', fontSize: '.95rem' }}>The customer's ticket page shows the new time straight away.</Box>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Keep the old time</Button>
        <Button variant="contained" disabled={!time || move.isPending} onClick={() => move.mutate()}>Move the booking</Button>
      </DialogActions>
    </Dialog>
  )
}
