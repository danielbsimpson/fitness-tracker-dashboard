import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import tabIcon from './assets/ds-fit-tab.png?inline';
import './index.css';

// An older HTML shell can still point to the original cached SVG.
const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
if (icon) {
  icon.type = 'image/png';
  icon.sizes.value = '32x32';
  icon.href = tabIcon;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
