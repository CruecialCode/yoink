import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../tokens/tokens.css';
import './base.css';
import { t } from './lib/t.js';
import { Home } from '../screens/home.jsx';

document.title = t('app.title');
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Home />
  </StrictMode>,
);
