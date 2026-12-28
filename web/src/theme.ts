import { createTheme } from '@mui/material/styles'
import type { Status } from './lib/types'

export const colours = {
  frame: '#12372A', // racing green, like the shop door
  frameSoft: '#E4ECE7',
  tag: '#FFC72C', // the card tag tied to every bike
  tagDark: '#E0A800',
  ink: '#17211C',
  quiet: '#56635C',
  line: '#D5DBD7',
  floor: '#F4F6F5',
}

/** One colour per step, used the same way on the board, the panel and the ticket. */
export const statusLook: Record<Status, { label: string; bar: string; fill: string; text: string }> = {
  Booked: { label: 'Booked', bar: '#2F6DB5', fill: '#E8F0F9', text: '#1D4C82' },
  InWorkshop: { label: 'On the workbench', bar: '#D98200', fill: '#FDF0DB', text: '#7E4B00' },
  Ready: { label: 'Ready to collect', bar: '#1E8A55', fill: '#E2F3EA', text: '#12613A' },
  Collected: { label: 'Collected', bar: '#98A39D', fill: '#EEF1EF', text: '#56635C' },
  Cancelled: { label: 'Cancelled', bar: '#B3423A', fill: '#F9E9E7', text: '#8A2E27' },
}

const sign = '"Barlow Condensed", "Arial Narrow", sans-serif'

export const theme = createTheme({
  palette: {
    primary: { main: colours.frame },
    secondary: { main: colours.tag, contrastText: colours.ink },
    text: { primary: colours.ink, secondary: colours.quiet },
    background: { default: colours.floor, paper: '#fff' },
    divider: colours.line,
  },
  shape: { borderRadius: 6 },
  typography: {
    fontFamily: 'Barlow, system-ui, sans-serif',
    fontSize: 15,
    h1: { fontFamily: sign, fontWeight: 700, fontSize: 'clamp(2.6rem, 6vw, 4.2rem)', lineHeight: 0.98, letterSpacing: '-0.01em' },
    h2: { fontFamily: sign, fontWeight: 600, fontSize: '1.75rem', lineHeight: 1.1 },
    h3: { fontFamily: sign, fontWeight: 600, fontSize: '1.35rem', lineHeight: 1.15 },
    button: { textTransform: 'none', fontWeight: 600, fontSize: '1rem' },
  },
  components: {
    MuiButton: { defaultProps: { disableElevation: true } },
    MuiPaper: { defaultProps: { elevation: 0 } },
    MuiCssBaseline: {
      styleOverrides: {
        '*:focus-visible': { outline: `3px solid ${colours.tagDark}`, outlineOffset: 2 },
        '@media (prefers-reduced-motion: reduce)': {
          '*': { animation: 'none !important', transition: 'none !important' },
        },
      },
    },
  },
})
