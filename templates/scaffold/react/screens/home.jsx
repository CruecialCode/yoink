// Home: a composition of components. Layout only; every string through t().
import { t } from '../src/lib/t.js';
import { Button } from '../components/button/button.jsx';
import './home.css';

export function Home() {
  return (
    <main className="home">
      <h1>{t('example.title')}</h1>
      <p>{t('example.body')}</p>
      <div className="home-actions">
        <Button label={t('example.action')} />
        <Button label={t('example.disabled')} disabled />
      </div>
    </main>
  );
}
