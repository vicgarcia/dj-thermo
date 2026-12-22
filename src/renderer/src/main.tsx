import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { StoreProvider } from './state.tsx'
import './index.css'

// platform-specific styles hang off this: the title bar, fonts, scrollbars, shortcut badges
document.documentElement.dataset.platform = window.thermo.platform

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StoreProvider>
      <App />
    </StoreProvider>
  </StrictMode>,
)
