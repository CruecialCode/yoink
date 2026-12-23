import { loadCatalog, t } from './lib/t.js';
import { loadSlots } from './lib/asset.js';
import { home } from '../screens/home.js';
import { about } from '../screens/about.js';

await Promise.all([loadCatalog(), loadSlots()]);
const onAbout = location.pathname.replace(/\/+$/, '') === '/about';
document.title = t(onAbout ? 'about.title' : 'app.title');
document.getElementById('app').replaceChildren(onAbout ? about() : home());
