import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './fonts.css';
import './styles.css';
import App from './App';
import { initFx } from './fx';
import { apply, effective, readPref } from './theme';

// Il tema si applica prima del primo disegno, per evitare il lampo del tema sbagliato.
apply(effective(readPref()));
initFx();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
