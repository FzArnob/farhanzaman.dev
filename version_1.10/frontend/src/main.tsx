import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';
import { startCollector } from './lib/collect';
import './site/styles/base.css';
import './site/styles/cursors.css';
import './site/styles/sections.css';
import './site/styles/pages.css';
import './site/styles/agent.css';
import './site/styles/mobile.css';
import './site/styles/themes.css';
// The seven looks built on dark or classic, and the look picker (after themes.css).
import './site/styles/skins.css';

// Analytics are queued from the first moment and sent in batches (lib/collect.ts).
startCollector();

// StrictMode is left out on purpose: the particle stage and the reveals are
// one-shot imperative effects that must not run twice.
createRoot(document.getElementById('root')!).render(
  <BrowserRouter>
    <App />
  </BrowserRouter>
);
