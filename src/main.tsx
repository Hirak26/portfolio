import '@fontsource/cinzel/500.css';
import '@fontsource/cinzel/700.css';
import '@fontsource/cinzel-decorative/700.css';
import '@fontsource-variable/eb-garamond/wght.css';
import '@fontsource-variable/eb-garamond/wght-italic.css';
import '@fontsource-variable/jetbrains-mono/wght.css';
import './styles/tokens.css';
import './scroll/scroll.css';

import { StrictMode } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { Scroll } from './scroll/Scroll';

const container = document.getElementById('scroll');
if (!container) throw new Error('index.html is missing its #scroll element');

const app = (
  <StrictMode>
    <Scroll />
  </StrictMode>
);

// A production build ships the scroll already rendered into the page, so it
// is readable before any script runs; in that case React only attaches to it.
if (container.firstElementChild) {
  hydrateRoot(container, app);
} else {
  createRoot(container).render(app);
}
