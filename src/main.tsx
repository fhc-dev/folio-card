import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { LandingPage } from './components/LandingPage.tsx';
import './index.css';

const pathname = window.location.pathname;
const isStudioRoute = pathname === '/app' || pathname.startsWith('/app/');

createRoot(document.getElementById('root')!).render(
  <StrictMode>{isStudioRoute ? <App /> : <LandingPage />}</StrictMode>
);
