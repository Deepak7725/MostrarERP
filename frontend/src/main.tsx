import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import './styles/fonts'
import './styles/tokens.css'
import './styles/global.css'
import { ToastProvider } from './shared/ui'
import { installNumberKeys } from './shared/ui/Field/numberKeys'
import { router } from './app/router'

installNumberKeys() // E.3: Next/Done on the number keypad, Enter moves to the next box, typed box stays in view

// Server data goes through TanStack Query (CLAUDE.md front-end conventions).
const queryClient = new QueryClient({
  defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 1 } },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </QueryClientProvider>
  </StrictMode>,
)
