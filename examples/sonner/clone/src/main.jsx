// Clone entry point: loads web fonts and favicon through asset() slots and mounts the Home screen.
// evidence: build.md#assets-and-fonts, taste/tokens.json#font
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../tokens/tokens.css';
import './base.css';
import { t } from './lib/t.js';
import { asset } from './lib/asset.js';
import { Home } from '../screens/home.jsx';

document.title = t('app.title');

const faviconLink = document.querySelector('link[rel="icon"]');
if (faviconLink) {
  faviconLink.setAttribute('href', asset('image-favicon'));
}

async function loadFonts() {
  if (typeof FontFace === 'undefined' || !document.fonts) return;
  try {
    const sans = new FontFace('Inter', `url(${asset('font-sans')}) format('woff2')`, {
      style: 'normal',
      weight: '100 900',
      display: 'swap',
    });
    const mono = new FontFace('Mono', `url(${asset('font-mono')}) format('woff2')`, {
      style: 'normal',
      weight: '400',
      display: 'swap',
    });
    const loaded = await Promise.all([sans.load(), mono.load()]);
    loaded.forEach((face) => document.fonts.add(face));
  } catch {
    // Fallback system fonts defined in --font-sans / --font-mono stay active.
  }
}

loadFonts();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Home />
  </StrictMode>,
);
