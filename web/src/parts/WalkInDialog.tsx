import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { api, ApiError } from '../lib/api'
import { duration, longDay, money } from '../lib/dates'
import type { Bench } from '../lib/types'
import { checkContact, ContactFields, noContact, type Contact } from './ContactFields'

/** For someone at the counter or on the phone. */
export function WalkInDialog({ date, start, bench, onClose, onDone }: {
  date: string; start: string; bench: Bench; onClose: () => void; onDone: () => void
}) {
  const services = useQuery({ queryKey: ['services'], queryFn: api.services })
  const [serviceId, setServiceId] = useState(0)
  const [contact, setContact] = useState<Contact>(noContact)
  const [errors, setErrors] = useState<Partial<Contact>>({})
  const add = useMutation({
    mutationFn: () => api.staffBook({ serviceId, date, start, benchId: bench.id, ...contact }),
    onSuccess: onDone,
    onError: (error) => error instanceof ApiError && setErrors(error.fields),
  })
  const submit = () => {
    const wrong = checkContact(contact)
    setErrors(wrong)
    if (serviceId && !Object.keys(wrong).length) add.mutate()
  }

  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{bench.mechanic}, {longDay(date)} at {start}</DialogTitle>
      <DialogContent sx={{ display: 'grid', gap: 2 }}>
        {add.error && <Alert severity="warning">{add.error.message}</Alert>}
        <TextField select label="Job" value={serviceId || ''} onChange={(e) => setServiceId(Number(e.target.value))} sx={{ mt: 1 }}>
          {(services.data ?? []).map((s) => <MenuItem key={s.id} value={s.id}>{s.name}, {duration(s.minutes)}, {money(s.price)}</MenuItem>)}
        </TextField>
        <ContactFields value={contact} errors={errors} onChange={(next) => { setContact(next); setErrors({}) }} />
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Close</Button>
        <Button variant="contained" disabled={!serviceId || add.isPending} onClick={submit}>Add the booking</Button>
      </DialogActions>
    </Dialog>
  )
}
