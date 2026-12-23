// Time-boxed announcement banner matching the live full-width 40px non-dismissible bar.
// evidence: build.md#routes-and-windows, parity/round-3/judge/banner-live.source.desktop.png
import { useEffect, useState } from 'react';
import { BANNER_WINDOW, LINKS } from '../../behavior/config.js';
import { t } from '../../src/lib/t.js';
import './banner.css';

function formatCountdown(remainingMs) {
  if (remainingMs >= 86400000) {
    const days = Math.floor(remainingMs / 86400000);
    return `${days} ${days === 1 ? t('banner.day-left') : t('banner.days-left')}`;
  }
  if (remainingMs >= 3600000) {
    const hours = Math.min(23, Math.ceil(remainingMs / 3600000));
    return `${hours} ${hours === 1 ? t('banner.hour-left') : t('banner.hours-left')}`;
  }
  const mins = Math.max(1, Math.ceil(remainingMs / 60000));
  return `${mins} ${mins === 1 ? t('banner.minute-left') : t('banner.minutes-left')}`;
}

export function Banner() {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    setNowMs(Date.now());
    const timer = window.setInterval(() => setNowMs(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);

  const remaining = BANNER_WINDOW.closeAt - nowMs;
  if (mounted && remaining <= 0) return null;

  return (
    <div className="site-banner">
      <a href={LINKS.banner} target="_blank" rel="noreferrer" className="site-banner-link">
        <span className="site-banner-headline">{t('banner.live-headline')}</span>
        <span className="site-banner-sub">
          {t('banner.live-comma')}
          {formatCountdown(remaining)}
          {t('banner.live-tail')}
        </span>
        <span className="site-banner-bang">{t('banner.live-bang')}</span>
        <svg
          aria-hidden="true"
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="site-banner-arrow"
        >
          <path d="M3 8h10M9 4l4 4-4 4" />
        </svg>
      </a>
    </div>
  );
}
