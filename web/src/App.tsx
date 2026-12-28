import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import Container from '@mui/material/Container'
import Typography from '@mui/material/Typography'
import { useQueryClient } from '@tanstack/react-query'
import { lazy, Suspense, type ReactNode } from 'react'
import { Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router'
import { useSession } from './lib/session'
import { BookPage } from './pages/BookPage'
import { SignInPage } from './pages/SignInPage'
import { TicketPage } from './pages/TicketPage'
import { colours } from './theme'

// Customers never download the staff screens.
const BoardPage = lazy(() => import('./pages/BoardPage'))
const PricesPage = lazy(() => import('./pages/PricesPage'))

const linkLook = {
  color: '#DCE8E1', px: { xs: 1, sm: 1.5 }, py: 0.75, minWidth: 0, whiteSpace: 'nowrap',
  '&:hover': { bgcolor: 'rgba(255,255,255,.1)' },
  '&.active': { color: '#fff', boxShadow: `inset 0 -3px ${colours.tag}`, borderRadius: 0 },
}

export function App() {
  const { staff, signOut } = useSession()
  const queries = useQueryClient()
  const wide = useLocation().pathname.startsWith('/staff')

  const leave = () => {
    signOut()
    queries.removeQueries({ queryKey: ['staff'] })
  }

  return (
    <Box sx={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <Box component="header" sx={{ bgcolor: colours.frame, color: '#fff' }}>
        <Container maxWidth={wide ? 'xl' : 'lg'} sx={{ display: 'flex', alignItems: 'center', gap: { xs: 0.5, sm: 1 }, minHeight: 60 }}>
          <Box component={Link} to="/" sx={{ display: 'flex', alignItems: 'center', gap: 1.25, color: 'inherit', textDecoration: 'none', mr: 'auto' }}>
            <Box component="img" src="/tag.svg" alt="" sx={{ width: 24, height: 24 }} />
            <Typography component="span" sx={{ fontFamily: '"Barlow Condensed"', fontWeight: 700, fontSize: { xs: '1.15rem', sm: '1.4rem' }, lineHeight: 1 }}>
              Brindle Lane Cycles
            </Typography>
          </Box>
          <Box component="nav" sx={{ display: 'flex', gap: { xs: 0, sm: 0.5 } }}>
            {staff ? (
              <>
                <Button component={NavLink} to="/staff/board" sx={linkLook}>Board</Button>
                {staff.role === 'Owner' && <Button component={NavLink} to="/staff/prices" sx={linkLook}>Prices</Button>}
                <Button onClick={leave} sx={linkLook}>Sign out</Button>
              </>
            ) : (
              <>
                <Button component={NavLink} to="/" end sx={linkLook}>Book</Button>
                <Button component={NavLink} to="/ticket" sx={linkLook}>My ticket</Button>
                <Button component={NavLink} to="/staff/board" sx={linkLook}>Staff</Button>
              </>
            )}
          </Box>
        </Container>
      </Box>

      <Box component="main" sx={{ flex: 1 }}>
        <Suspense fallback={<Box sx={{ p: 8, textAlign: 'center' }}><CircularProgress aria-label="Loading" /></Box>}>
          <Routes>
            <Route path="/" element={<BookPage />} />
            <Route path="/ticket/:code?" element={<TicketPage />} />
            <Route path="/staff" element={<Navigate to="/staff/board" replace />} />
            <Route path="/staff/board" element={<StaffOnly><BoardPage /></StaffOnly>} />
            <Route path="/staff/prices" element={<StaffOnly owner><PricesPage /></StaffOnly>} />
            <Route path="*" element={<NotHere />} />
          </Routes>
        </Suspense>
      </Box>

      <Box component="footer" sx={{ borderTop: 1, borderColor: 'divider', py: 2 }}>
        <Container maxWidth={wide ? 'xl' : 'lg'}>
          <Typography variant="body2" color="text.secondary">
            Sample project. The shop, the staff and the customers are made up.
          </Typography>
        </Container>
      </Box>
    </Box>
  )
}

function StaffOnly({ children, owner }: { children: ReactNode; owner?: boolean }) {
  const { staff } = useSession()
  if (!staff) return <SignInPage />
  if (owner && staff.role !== 'Owner') return <Navigate to="/staff/board" replace />
  return children
}

function NotHere() {
  return (
    <Container maxWidth="lg" sx={{ py: 8 }}>
      <Typography variant="h1">Wrong turn.</Typography>
      <Typography sx={{ my: 2 }}>There's no page at this address.</Typography>
      <Button component={Link} to="/" variant="contained">Book a repair</Button>
    </Container>
  )
}
