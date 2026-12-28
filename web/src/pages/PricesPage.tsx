import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Container from '@mui/material/Container'
import FormControlLabel from '@mui/material/FormControlLabel'
import InputAdornment from '@mui/material/InputAdornment'
import Skeleton from '@mui/material/Skeleton'
import Switch from '@mui/material/Switch'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from '../lib/api'
import { duration } from '../lib/dates'
import type { EditableService } from '../lib/types'

export default function PricesPage() {
  const services = useQuery({ queryKey: ['staff', 'services'], queryFn: api.allServices })
  return (
    <Container maxWidth="md" sx={{ py: { xs: 3, md: 5 } }}>
      <Typography variant="h1" sx={{ fontSize: '2.8rem' }}>Prices</Typography>
      <Typography sx={{ mt: 1, mb: 3 }}>New bookings use the new price at once. Bikes already booked keep the old one.</Typography>
      {services.isPending && <Skeleton variant="rounded" height={320} />}
      {services.error && <Alert severity="error">{services.error.message}</Alert>}
      <Box sx={{ bgcolor: 'background.paper', border: 1, borderColor: 'divider', borderRadius: 1 }}>
        {services.data?.map((s) => <PriceRow key={s.id} service={s} />)}
      </Box>
    </Container>
  )
}

function PriceRow({ service }: { service: EditableService }) {
  const queries = useQueryClient()
  const [price, setPrice] = useState(String(service.price))
  const amount = Number(price)
  const valid = price.trim() !== '' && amount >= 0 && amount <= 10000
  const save = useMutation({
    mutationFn: (active: boolean) => api.changeService(service.id, valid ? amount : service.price, active),
    onSuccess: () => {
      queries.invalidateQueries({ queryKey: ['staff', 'services'] })
      queries.invalidateQueries({ queryKey: ['services'] })
    },
  })
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr auto', sm: '1fr 130px 90px 130px' }, gap: 2, alignItems: 'center', p: 2, '& + &': { borderTop: 1, borderColor: 'divider' } }}>
      <Box sx={{ gridColumn: { xs: '1 / -1', sm: 'auto' } }}>
        <Typography variant="h3">{service.name}</Typography>
        <Typography variant="body2" color="text.secondary">{duration(service.minutes)}</Typography>
        {save.error && <Typography variant="body2" color="error">{save.error.message}</Typography>}
      </Box>
      <TextField size="small" label={`New price for ${service.name.toLowerCase()}`} type="number" value={price} error={!valid} onChange={(e) => setPrice(e.target.value)}
        slotProps={{ input: { startAdornment: <InputAdornment position="start">£</InputAdornment> }, htmlInput: { min: 0, max: 10000, step: '0.5' }, inputLabel: { sx: { position: 'absolute', clipPath: 'inset(50%)' } } }} sx={{ '& legend': { display: 'none' }, '& fieldset': { top: 0 } }} />
      <Button variant="outlined" disabled={!valid || amount === service.price || save.isPending} onClick={() => save.mutate(service.active)}>Save</Button>
      <FormControlLabel label={service.active ? 'On offer' : 'Hidden'} control={<Switch checked={service.active} disabled={save.isPending} onChange={(e) => save.mutate(e.target.checked)} />} />
    </Box>
  )
}
