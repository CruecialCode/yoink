// Hero section with masked 3-card decorative toast stack, display headline, paired CTAs, and docs link.
// evidence: taste/measure/styles.css, intent/soul.md#6, screens/home.json
import { notify } from '../../behavior/toastStore.js';
import { LINKS } from '../../behavior/config.js';
import { t } from '../../src/lib/t.js';
import './hero.css';

export function Hero() {
  const handleRenderToast = () => {
    notify(t('home.product'), {
      description: t('home.an-opinionated-toast-component-for'),
    });
  };

  return (
    <div className="hero-wrapper">
      <div className="hero-toast-wrapper" aria-hidden="true">
        <div className="hero-toast" />
        <div className="hero-toast" />
        <div className="hero-toast" />
      </div>
      <h1 className="hero-heading">{t('home.product')}</h1>
      <p className="hero-lead">{t('home.an-opinionated-toast-component-for')}</p>
      <div className="hero-buttons">
        <button
          type="button"
          data-primary=""
          onClick={handleRenderToast}
          className="hero-button"
        >
          {t('home.render-a-toast')}
        </button>
        <a
          className="hero-button"
          href={LINKS.github}
          target="_blank"
          rel="noreferrer"
        >
          {t('home.github')}
        </a>
      </div>
      <a href={LINKS.docs} className="hero-link">
        {t('home.documentation')}
      </a>
    </div>
  );
}
