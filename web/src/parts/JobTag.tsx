import Box from '@mui/material/Box'
import type { ReactNode } from 'react'
import { colours } from '../theme'

/** The card tag a workshop ties to every bike. It fills in while you book. */
export function JobTag({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  const cut = 26
  return (
    <Box sx={{ position: 'relative', pt: 3.5 }}>
      <Box aria-hidden component="svg" viewBox="0 0 60 60" sx={{ position: 'absolute', top: -8, left: '50%', width: 60, height: 60, ml: '-30px', zIndex: 1, pointerEvents: 'none' }}>
        <path d="M30 55 C 12 34, 20 8, 33 1 M30 55 C 46 36, 42 14, 33 1" fill="none" stroke={colours.quiet} strokeWidth="1.6" />
      </Box>
      <Box sx={{
        bgcolor: colours.tag, color: colours.ink, px: 3, pt: 6, pb: 2.5,
        clipPath: `polygon(${cut}px 0, calc(100% - ${cut}px) 0, 100% ${cut}px, 100% 100%, 0 100%, 0 ${cut}px)`,
        backgroundImage: `radial-gradient(circle at 50% 24px, ${colours.floor} 0 8px, ${colours.tagDark} 8.5px 13px, transparent 13.5px)`,
      }}>
        {children}
      </Box>
      {footer && <Box sx={{ pt: 2 }}>{footer}</Box>}
    </Box>
  )
}

export function TagLine({ label, value, empty = 'not chosen yet' }: { label: string; value?: ReactNode; empty?: string }) {
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: '76px 1fr', py: 1, borderBottom: '1px solid rgba(23,33,28,.28)', alignItems: 'baseline' }}>
      <Box component="dt" sx={{ fontSize: '.9rem' }}>{label}</Box>
      <Box component="dd" sx={{ m: 0, fontWeight: value ? 600 : 400, opacity: value ? 1 : 0.65, overflowWrap: 'anywhere' }}>{value ?? empty}</Box>
    </Box>
  )
}
