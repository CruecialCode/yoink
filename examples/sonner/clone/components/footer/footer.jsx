// Minimal footer with hairline separator, 24x24 circular author avatar from asset(), and author link.
// evidence: taste/measure/styles.css, raw/src/app_page-ca4ed441dbbf6f32.js
import { LINKS } from '../../behavior/config.js';
import { asset } from '../../src/lib/asset.js';
import { t } from '../../src/lib/t.js';
import './footer.css';

export function Footer() {
  return (
    <footer className="site-footer">
      <div className="site-footer-container">
        <p className="site-footer-byline">
          <img
            src={asset('image-avatar')}
            alt={t('ui.author-avatar-alt')}
            width={24}
            height={24}
            loading="lazy"
            className="site-footer-avatar"
          />
          <span>
            {t('home.by')}{' '}
            <a href={LINKS.author} target="_blank" rel="noreferrer" className="site-footer-link">
              {t('home.emil-kowalski')}
            </a>
          </span>
        </p>
      </div>
    </footer>
  );
}
