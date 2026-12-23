// Monochrome code snippet block and click-to-copy install bar with 150ms icon swap feedback.
// evidence: taste/measure/styles.css, taste/rules.md#rule-4, raw/src/app_page-ca4ed441dbbf6f32.js
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { copyText } from '../../behavior/adapters/storage.js';
import { tokenizeCode } from '../../behavior/syntaxHighlight.js';
import { t } from '../../src/lib/t.js';
import './codeBlock.css';

const COPY_SWAP_MS = 150;

function CopyIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="14"
      height="14"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
      shapeRendering="geometricPrecision"
      aria-hidden="true"
    >
      <path d="M8 17.929H6c-1.105 0-2-.912-2-2.036V5.036C4 3.91 4.895 3 6 3h8c1.105 0 2 .911 2 2.036v1.866m-6 .17h8c1.105 0 2 .91 2 2.035v10.857C20 21.09 19.105 22 18 22h-8c-1.105 0-2-.911-2-2.036V9.107c0-1.124.895-2.036 2-2.036z" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="14"
      height="14"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
      shapeRendering="geometricPrecision"
      aria-hidden="true"
    >
      <path d="M20 6L9 17l-5-5" />
    </svg>
  );
}

function AnimatedCopyIcon({ copied }) {
  const [shown, setShown] = useState(copied);
  const [phase, setPhase] = useState('idle');
  const shownRef = useRef(copied);
  const timersRef = useRef([]);

  useEffect(() => {
    timersRef.current.forEach((id) => clearTimeout(id));
    timersRef.current = [];

    if (copied === shownRef.current) return undefined;

    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reducedMotion) {
      shownRef.current = copied;
      setShown(copied);
      setPhase('idle');
      return undefined;
    }

    setPhase('exiting');
    const swapTimer = setTimeout(() => {
      shownRef.current = copied;
      setShown(copied);
      setPhase('entering');
      const settleTimer = setTimeout(() => {
        setPhase('idle');
      }, COPY_SWAP_MS);
      timersRef.current.push(settleTimer);
    }, COPY_SWAP_MS);
    timersRef.current.push(swapTimer);

    return () => {
      timersRef.current.forEach((id) => clearTimeout(id));
      timersRef.current = [];
    };
  }, [copied]);

  return (
    <span
      className="copy-icon-slot"
      data-phase={phase}
      key={shown ? 'check' : 'copy'}
    >
      {shown ? <CheckIcon /> : <CopyIcon />}
    </span>
  );
}

export function InstallBar() {
  const [copying, setCopying] = useState(0);
  const command = t('home.npm-install-product');

  const handleCopy = useCallback(() => {
    copyText(command);
    setCopying((c) => c + 1);
    setTimeout(() => {
      setCopying((c) => Math.max(0, c - 1));
    }, 2000);
  }, [command]);

  return (
    <div className="install-wrapper">
      <h2>{t('home.installation')}</h2>
      <code className="install-code" onClick={handleCopy}>
        {command}{' '}
        <button
          type="button"
          aria-label={t('ui.copy-code')}
          className="install-copy"
        >
          <AnimatedCopyIcon copied={copying > 0} />
        </button>
      </code>
    </div>
  );
}

export function CodeBlock({ children }) {
  const [copying, setCopying] = useState(0);
  const code = String(children || '');

  const lines = useMemo(() => tokenizeCode(code), [code]);

  const handleCopy = useCallback(() => {
    copyText(code);
    setCopying((c) => c + 1);
    setTimeout(() => {
      setCopying((c) => Math.max(0, c - 1));
    }, 2000);
  }, [code]);

  return (
    <div className="code-outer">
      <button
        type="button"
        className="code-copy-btn"
        onClick={handleCopy}
        aria-label={t('ui.copy-code')}
      >
        <AnimatedCopyIcon copied={copying > 0} />
      </button>
      <pre className="code-wrapper">
        <div className="code-root">
          <div />
          {lines.map((tokens, lineIdx) => (
            <div className="code-line" key={`line-${lineIdx}`}>
              {tokens.length === 0 ? (
                <span className="code-empty-line">{'\n'}</span>
              ) : (
                tokens.map((tok, tokIdx) => (
                  <span className={`tok-${tok.kind}`} key={`tok-${lineIdx}-${tokIdx}`}>
                    {tok.text}
                  </span>
                ))
              )}
            </div>
          ))}
        </div>
      </pre>
    </div>
  );
}
