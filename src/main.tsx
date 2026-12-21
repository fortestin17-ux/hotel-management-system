import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import 'flag-icons/css/flag-icons.min.css';
import './i18n/config';
import { AuthProvider } from './services/authContext';

createRoot(document.getElementById('root')!).render(
  <AuthProvider>
    <App />
  </AuthProvider>
);
