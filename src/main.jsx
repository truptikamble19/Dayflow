import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// REGISTER DAYFLOW SERVICE WORKER
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("/sw.js")
      .then((registration) => {
        console.log(
          "Dayflow service worker registered:",
          registration.scope
        );
      })
      .catch((error) => {
        console.error(
          "Dayflow service worker registration failed:",
          error
        );
      });
  });
}
