import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

if (import.meta.env.DEV) {
  // Dev-only hook used by automated smoke checks.
  import('./ai/hybrid').then(({ runHybrid }) => {
    (window as unknown as { __runHybrid: typeof runHybrid }).__runHybrid = runHybrid;
  });
}
