import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './style.css'
import Reviews from './comms/Reviews.jsx'
import { VisitorChat } from './comms/LiveChat.jsx'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    {new URLSearchParams(location.search).get('chat') === '1' ? <VisitorChat />
      : new URLSearchParams(location.search).get('review') === '1' ? <Reviews />
      : <App />}
  </React.StrictMode>
)
