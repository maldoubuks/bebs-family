import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import GuestApp, { PreviewBanner } from './GuestApp.jsx';
import './tailwind.css';
import './cinema.css';
import { startAutoUpdate } from './autoUpdate.js';
import { readGuestToken, PREVIEW_TOKEN } from './space.js';

startAutoUpdate();

// Un lien d'espace invité ouvre uniquement cet espace, jamais le vôtre.
const guestToken = readGuestToken();

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    {guestToken === PREVIEW_TOKEN && <PreviewBanner />}
    {guestToken ? <GuestApp token={guestToken} /> : <App />}
  </React.StrictMode>
);
