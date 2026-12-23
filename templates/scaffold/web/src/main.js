import { loadCatalog, t } from './lib/t.js';
import { loadSlots } from './lib/asset.js';
import { home } from '../screens/home.js';

await Promise.all([loadCatalog(), loadSlots()]);
document.title = t('app.title');
document.getElementById('app').replaceChildren(home());
