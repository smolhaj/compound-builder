import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ErrorBoundary } from './ui/safety/safety'
import { installGlobalErrors } from './ui/safety/globalErrors'
import { installIconLabels } from './ui/safety/a11y'

installGlobalErrors()
installIconLabels()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary><App /></ErrorBoundary>
  </StrictMode>,
)
