import Box from '@mui/material/Box'
import type { LiveState } from '../lib/live'

const look: Record<LiveState, { colour: string; text: string }> = {
  live: { colour: '#1E8A55', text: 'Updating live' },
  connecting: { colour: '#98A39D', text: 'Connecting' },
  lost: { colour: '#B3423A', text: 'Reconnecting' },
}

export function LiveDot({ state }: { state: LiveState }) {
  const { colour, text } = look[state]
  return (
    <Box role="status" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.9, fontSize: '.9rem', color: 'text.secondary', whiteSpace: 'nowrap' }}>
      <Box sx={{ width: 9, height: 9, borderRadius: '50%', bgcolor: colour }} />
      {text}
    </Box>
  )
}
