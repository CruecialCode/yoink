// Interactive showcase sections (Usage, Types, Position, Expand, Other, Course) wired to the toast store.
// evidence: raw/src/app_page-ca4ed441dbbf6f32.js, screens/flows.md, intent/soul.md#7
import { useMemo, useState } from 'react';
import { notify } from '../../behavior/toastStore.js';
import { LINKS, POSITIONS } from '../../behavior/config.js';
import { t } from '../../src/lib/t.js';
import { CodeBlock } from '../code-block/codeBlock.jsx';
import './demoSection.css';

export function UsageSection() {
  return (
    <div className="demo-section">
      <h2>{t('home.usage')}</h2>
      <p>{t('home.render-the-toaster-in-the')}</p>
      <CodeBlock>{t('snippet.usage')}</CodeBlock>
    </div>
  );
}

export function TypesSection() {
  const items = useMemo(
    () => [
      {
        name: t('home.default'),
        snippet: t('snippet.type-default'),
        action: () => notify(t('toast.event-has-been-created')),
      },
      {
        name: t('home.description'),
        snippet: t('snippet.type-description'),
        action: () =>
          notify(t('toast.event-has-been-created'), {
            description: t('toast.monday-january-3rd-at-6-2'),
          }),
      },
      {
        name: t('home.success'),
        snippet: t('snippet.type-success'),
        action: () => notify.success(t('toast.event-has-been-created')),
      },
      {
        name: t('home.info'),
        snippet: t('snippet.type-info'),
        action: () => notify.info(t('toast.be-at-the-area-10-2')),
      },
      {
        name: t('home.warning'),
        snippet: t('snippet.type-warning'),
        action: () => notify.warning(t('toast.event-start-time-cannot-be-2')),
      },
      {
        name: t('home.error'),
        snippet: t('snippet.type-error'),
        action: () => notify.error(t('toast.event-has-not-been-created-2')),
      },
      {
        name: t('home.action'),
        snippet: t('snippet.type-action'),
        action: () =>
          notify.message(t('toast.event-has-been-created'), {
            action: {
              label: t('toast.undo-2'),
              onClick: () => console.log(t('toast.action-log')),
            },
          }),
      },
      {
        name: t('home.promise'),
        snippet: t('snippet.type-promise'),
        action: () =>
          notify.promise(
            () =>
              new Promise((resolve) => {
                setTimeout(() => resolve({ name: t('toast.promise-name') }), 2000);
              }),
            {
              loading: t('toast.loading-3'),
              success: (data) => `${data.name}${t('toast.promise-success-suffix')}`,
              error: t('toast.promise-error'),
            },
          ),
      },
      {
        name: t('home.custom'),
        snippet: t('snippet.type-custom'),
        action: () =>
          notify(<div>{t('toast.a-custom-toast-with-default')}</div>, {
            duration: 1000000,
          }),
      },
    ],
    [],
  );

  const [active, setActive] = useState(items[0]);

  return (
    <div className="demo-section">
      <h2>{t('home.types')}</h2>
      <p>{t('home.you-can-customize-the-type').replace('render, and', 'render,\u00a0and')}</p>
      <div className="demo-buttons">
        {items.map((item) => (
          <button
            type="button"
            key={item.name}
            className="demo-btn"
            data-active={String(active.name === item.name)}
            onClick={() => {
              item.action();
              setActive(item);
            }}
          >
            {item.name}
          </button>
        ))}
      </div>
      <CodeBlock>{active.snippet}</CodeBlock>
    </div>
  );
}

export function PositionSection({ position, setPosition }) {
  return (
    <div className="demo-section">
      <h2>{t('home.position')}</h2>
      <p>{t('home.swipe-direction-changes-depending-on')}</p>
      <div className="demo-buttons">
        {POSITIONS.map((pos) => (
          <button
            type="button"
            key={pos}
            className="demo-btn"
            data-active={String(position === pos)}
            onClick={() => {
              setPosition(pos);
              notify.getActiveItems().forEach((item) => notify.dismiss(item.id));
              notify(t('toast.event-has-been-created'), {
                description: t('toast.monday-january-3rd-at-6-2'),
              });
            }}
          >
            {t(`home.${pos}`)}
          </button>
        ))}
      </div>
      <CodeBlock>{`${t('snippet.position-prefix')}${position}${t('snippet.position-suffix')}`}</CodeBlock>
    </div>
  );
}

export function ExpandSection({ expand, setExpand }) {
  return (
    <div className="demo-section">
      <h2>{t('home.expand')}</h2>
      <p>
        {t('home.expand-desc-before')}
        <code className="inline-code">{t('home.visibletoasts')}</code>
        {t('home.expand-desc-after')}
      </p>
      <div className="demo-buttons">
        <button
          type="button"
          className="demo-btn"
          data-active={String(expand)}
          onClick={() => {
            notify(t('toast.event-has-been-created'), {
              description: t('toast.monday-january-3rd-at-6-2'),
            });
            setExpand(true);
          }}
        >
          {t('home.expand')}
        </button>
        <button
          type="button"
          className="demo-btn"
          data-active={String(!expand)}
          onClick={() => {
            notify(t('toast.event-has-been-created'), {
              description: t('toast.monday-january-3rd-at-6-2'),
            });
            setExpand(false);
          }}
        >
          {t('home.default')}
        </button>
      </div>
      <CodeBlock>{`${t('snippet.expand-prefix')}${String(expand)}${t('snippet.expand-suffix')}`}</CodeBlock>
    </div>
  );
}

export function OtherSection({ setRichColors, setCloseButton }) {
  const items = useMemo(
    () => [
      {
        name: t('home.rich-colors-success'),
        kind: 'rich',
        snippet: t('snippet.type-success'),
        action: () => {
          notify.success(t('toast.event-has-been-created'));
          setRichColors(true);
        },
      },
      {
        name: t('home.rich-colors-error'),
        kind: 'rich',
        snippet: t('snippet.type-error'),
        action: () => {
          notify.error(t('toast.event-has-not-been-created-2'));
          setRichColors(true);
        },
      },
      {
        name: t('home.rich-colors-info'),
        kind: 'rich',
        snippet: t('snippet.type-info'),
        action: () => {
          notify.info(t('toast.be-at-the-area-10-2'));
          setRichColors(true);
        },
      },
      {
        name: t('home.rich-colors-warning'),
        kind: 'rich',
        snippet: t('snippet.type-warning'),
        action: () => {
          notify.warning(t('toast.event-start-time-cannot-be-2'));
          setRichColors(true);
        },
      },
      {
        name: t('home.close-button'),
        kind: 'close',
        snippet: t('snippet.other-close'),
        action: () => {
          notify(t('toast.event-has-been-created'), {
            description: t('toast.monday-january-3rd-at-6-2'),
          });
          setCloseButton((prev) => !prev);
        },
      },
      {
        name: t('home.headless'),
        kind: 'headless',
        snippet: t('snippet.other-headless'),
        action: () => {
          notify.custom((id) => (
            <div className="headless-card">
              <p className="headless-title">{t('toast.event-created')}</p>
              <p className="headless-desc">{t('toast.today-at-4-00pm-louvre')}</p>
              <button
                type="button"
                className="headless-close"
                aria-label={t('toast.dismiss-2')}
                onClick={() => notify.dismiss(id)}
              >
                <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                  <path d="M2.96967 2.96967C3.26256 2.67678 3.73744 2.67678 4.03033 2.96967L8 6.939L11.9697 2.96967C12.2626 2.67678 12.7374 2.67678 13.0303 2.96967C13.3232 3.26256 13.3232 3.73744 13.0303 4.03033L9.061 8L13.0303 11.9697C13.2966 12.2359 13.3208 12.6526 13.1029 12.9462L13.0303 13.0303C12.7374 13.3232 12.2626 13.3232 11.9697 13.0303L8 9.061L4.03033 13.0303C3.73744 13.3232 3.26256 13.3232 2.96967 13.0303C2.67678 12.7374 2.67678 12.2626 2.96967 11.9697L6.939 8L2.96967 4.03033C2.7034 3.76406 2.6792 3.3474 2.89705 3.05379L2.96967 2.96967Z" />
                </svg>
              </button>
            </div>
          ));
          setCloseButton((prev) => !prev);
        },
      },
    ],
    [setCloseButton, setRichColors],
  );

  const [active, setActive] = useState(items[0]);
  const hasRich = active.kind === 'rich';
  const hasClose = active.kind === 'close';

  const renderedSnippet = `${active.snippet}${t('snippet.other-comment')}${hasRich ? t('snippet.other-rich-prop') : ''} ${hasClose ? t('snippet.other-close-prop') : ''}${t('snippet.other-end')}`;

  return (
    <div className="demo-section">
      <h2>{t('home.other')}</h2>
      <div className="demo-buttons">
        {items.map((item) => (
          <button
            type="button"
            key={item.name}
            className="demo-btn"
            onClick={() => {
              item.action();
              setActive(item);
            }}
          >
            {item.name}
          </button>
        ))}
      </div>
      <CodeBlock>{renderedSnippet}</CodeBlock>
    </div>
  );
}

export function CourseSection() {
  return (
    <div className="demo-section">
      <h2>{t('home.want-to-learn-how-to')}</h2>
      <p>{t('home.i-created-a-course-that')}</p>
      <a
        href={LINKS.course}
        target="_blank"
        rel="noreferrer"
        className="course-link"
      >
        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M13.1161 5.36612C13.6043 4.87796 14.3957 4.87796 14.8839 5.36612L20.6339 11.1161C20.8683 11.3505 21 11.6685 21 12C21 12.3315 20.8683 12.6494 20.6339 12.8839L14.8839 18.6339C14.3957 19.122 13.6043 19.122 13.1161 18.6339C12.628 18.1457 12.628 17.3543 13.1161 16.8661L16.7322 13.25H4.25C3.55964 13.25 3 12.6903 3 12C3 11.3096 3.55964 10.75 4.25 10.75H16.7322L13.1161 7.13388C12.628 6.64573 12.628 5.85427 13.1161 5.36612Z"
            fill="currentColor"
          />
        </svg>
        <span className="course-link-text">{t('home.check-out-my-animations-course')}</span>
      </a>
    </div>
  );
}
