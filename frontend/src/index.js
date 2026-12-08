import React from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { LoginProvider } from './pages/LoginContext';

const container = document.getElementById('root');
const root = createRoot(container);

root.render(
  <React.StrictMode>
    <LoginProvider>
      <App />
    </LoginProvider>
  </React.StrictMode>
);
