import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import tabIcon from './assets/ds-fit-tab.png?inline';
import './index.css';

// Publish a fresh icon after navigation, including back/forward cache restores.
function showTabIcon() {
  const icon = document.createElement('link');
  icon.rel = 'icon';
  icon.type = 'image/png';
  icon.sizes.value = '32x32';
  icon.href = tabIcon;
  document.head.querySelectorAll('link[rel~="icon"]').forEach(link => link.remove());
  document.head.append(icon);
}

window.addEventListener('pageshow', showTabIcon);
window.addEventListener('hashchange', showTabIcon);
if (document.readyState === 'complete') showTabIcon();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
