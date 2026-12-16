import '@fontsource-variable/inter';
import '@fontsource/barlow-semi-condensed/600.css';
import '@fontsource/barlow-semi-condensed/700.css';
import './styles.css';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { ApiRequestError } from './lib/api';

if (localStorage.getItem('msingi-theme') === 'dark') document.documentElement.classList.add('dark');

// Retry once for a dropped connection or a server fault; a 4xx answer will not change on a second try.
const retry = (count: number, e: unknown) => count < 1 && !(e instanceof ApiRequestError && e.status < 500);
const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry } } });
const root = document.getElementById('root');
if (!root) throw new Error('#root missing');

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
);
