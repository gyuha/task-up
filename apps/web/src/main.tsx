import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { queryClient } from './api';
import { App } from './App';
import './styles.css';
import { Toast } from './toast';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter><App /></BrowserRouter>
      <Toast />
    </QueryClientProvider>
  </StrictMode>,
);

// 개발 서버에서는 켜지 않는다.
if (import.meta.env.PROD) void navigator.serviceWorker?.register('/sw.js');
