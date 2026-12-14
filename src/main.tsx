import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@/styles/tokens.css';
import { AntdThemeProvider } from '@/components/providers/AntdThemeProvider';
import App from '@/App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AntdThemeProvider>
      <App />
    </AntdThemeProvider>
  </StrictMode>
);
