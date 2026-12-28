import Box from '@mui/material/Box'
import TextField from '@mui/material/TextField'

export interface Contact { customerName: string; phone: string; bike: string; problem: string }
export const noContact: Contact = { customerName: '', phone: '', bike: '', problem: '' }

export function checkContact(c: Contact): Partial<Contact> {
  const wrong: Partial<Contact> = {}
  if (c.customerName.trim().length < 2) wrong.customerName = 'Enter your name.'
  if (!/^[0-9+()\-\s]{6,30}$/.test(c.phone.trim())) wrong.phone = 'Enter a phone number we can call.'
  if (c.bike.trim().length < 2) wrong.bike = 'Tell us the make and model, or the colour.'
  return wrong
}

export function ContactFields({ value, errors, onChange }: {
  value: Contact; errors: Partial<Contact>; onChange: (next: Contact) => void
}) {
  const field = (name: keyof Contact, label: string, hint: string, more: object = {}) => (
    <TextField
      label={label} name={name} value={value[name]} error={!!errors[name]} helperText={errors[name] ?? hint} fullWidth
      onChange={(e) => onChange({ ...value, [name]: e.target.value })} {...more}
    />
  )
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { sm: '1fr 1fr' }, gap: 2 }}>
      {field('customerName', 'Name', ' ', { autoComplete: 'name', slotProps: { htmlInput: { maxLength: 80 } } })}
      {field('phone', 'Phone', 'Only used about this repair.', { type: 'tel', autoComplete: 'tel', slotProps: { htmlInput: { maxLength: 30 } } })}
      <Box sx={{ gridColumn: '1 / -1' }}>
        {field('bike', 'Bike', 'Make and model, or just the colour.', { slotProps: { htmlInput: { maxLength: 80 } } })}
      </Box>
      <Box sx={{ gridColumn: '1 / -1' }}>
        {field('problem', "What's wrong with it? (optional)", ' ', { multiline: true, minRows: 2, slotProps: { htmlInput: { maxLength: 500 } } })}
      </Box>
    </Box>
  )
}
