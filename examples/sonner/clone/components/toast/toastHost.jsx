// From-scratch toast notification host and item components implementing stacked physics,
// multi-direction swipe dismissal, hover/visibility timer pausing, promise transitions, and Alt+T focus.
// evidence: build.md#state-and-data-model, intent/soul.md#1-8, screens/flows.md
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { notificationStore } from '../../behavior/toastStore.js';
import { useDocumentHidden } from '../../behavior/useDocumentHidden.js';
import { t } from '../../src/lib/t.js';
import './toastHost.css';

const VISIBLE_TOASTS_AMOUNT = 3;
const VIEWPORT_OFFSET = '24px';
const MOBILE_VIEWPORT_OFFSET = '16px';
const TOAST_LIFETIME = 4000;
const TOAST_WIDTH = 356;
const GAP = 14;
const SWIPE_THRESHOLD = 45;
const VELOCITY_THRESHOLD = 0.11;
const TIME_BEFORE_UNMOUNT = 200;

const SPINNER_BARS = Array.from({ length: 12 }, (_, idx) => idx);

function StatusIcon({ type }) {
  if (type === 'success') {
    return (
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" height="20" width="20" aria-hidden="true">
        <path
          fillRule="evenodd"
          d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.857-9.809a.75.75 0 00-1.214-.882l-3.483 4.79-1.88-1.88a.75.75 0 10-1.06 1.061l2.5 2.5a.75.75 0 001.137-.089l4-5.5z"
          clipRule="evenodd"
        />
      </svg>
    );
  }
  if (type === 'info') {
    return (
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" height="20" width="20" aria-hidden="true">
        <path
          fillRule="evenodd"
          d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a.75.75 0 000 1.5h.253a.25.25 0 01.244.304l-.459 2.066A1.75 1.75 0 0010.747 15H11a.75.75 0 000-1.5h-.253a.25.25 0 01-.244-.304l.459-2.066A1.75 1.75 0 009.253 9H9z"
          clipRule="evenodd"
        />
      </svg>
    );
  }
  if (type === 'warning') {
    return (
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" height="20" width="20" aria-hidden="true">
        <path
          fillRule="evenodd"
          d="M9.401 3.003c1.155-2 4.043-2 5.197 0l7.355 12.748c1.154 2-.29 4.5-2.599 4.5H4.645c-2.309 0-3.752-2.5-2.598-4.5L9.4 3.003zM12 8.25a.75.75 0 01.75.75v3.75a.75.75 0 01-1.5 0V9a.75.75 0 01.75-.75zm0 8.25a.75.75 0 100-1.5.75.75 0 000 1.5z"
          clipRule="evenodd"
        />
      </svg>
    );
  }
  if (type === 'error') {
    return (
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" height="20" width="20" aria-hidden="true">
        <path
          fillRule="evenodd"
          d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-8-5a.75.75 0 01.75.75v4.5a.75.75 0 01-1.5 0v-4.5A.75.75 0 0110 5zm0 10a1 1 0 100-2 1 1 0 000 2z"
          clipRule="evenodd"
        />
      </svg>
    );
  }
  return null;
}

function CloseIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  );
}

function RadialSpinner({ visible }) {
  return (
    <div className="toast-loading-wrapper" data-visible={visible}>
      <div className="toast-spinner">
        {SPINNER_BARS.map((bar) => (
          <div
            className="toast-loading-bar"
            key={`spinner-bar-${bar}`}
            style={{
              animationDelay: `${(-1.2 + bar * 0.1).toFixed(1)}s`,
              transform: `rotate(${bar === 0 ? 0.0001 : bar * 30}deg) translate(146%)`,
            }}
          />
        ))}
      </div>
    </div>
  );
}

function getDefaultSwipeDirections(position) {
  const [y, x] = position.split('-');
  const directions = [];
  if (y) directions.push(y);
  if (x && x !== 'center') directions.push(x);
  return directions;
}

function ToastItem({
  item,
  index,
  items,
  expanded,
  interacting,
  position,
  visibleToasts,
  expandByDefault,
  closeButton,
  richColors,
  heights,
  setHeights,
  removeItem,
  durationFromHost,
}) {
  const [mounted, setMounted] = useState(false);
  const [removed, setRemoved] = useState(false);
  const [swiping, setSwiping] = useState(false);
  const [swipeOut, setSwipeOut] = useState(false);
  const [swiped, setSwiped] = useState(false);
  const [swipeDirection, setSwipeDirection] = useState(null);
  const [swipeOutDirection, setSwipeOutDirection] = useState(null);
  const [offsetBeforeRemove, setOffsetBeforeRemove] = useState(0);
  const [initialHeight, setInitialHeight] = useState(0);

  const itemRef = useRef(null);
  const dragStartTime = useRef(null);
  const pointerStartRef = useRef(null);
  const offsetRef = useRef(0);
  const closeTimerStartTimeRef = useRef(0);
  const lastCloseTimerStartTimeRef = useRef(0);

  const isFront = index === 0;
  const isVisible = index + 1 <= visibleToasts;
  const itemType = item.type;
  const dismissible = item.dismissible !== false;
  const isStyled = !(item.jsx || item.unstyled);
  const [y, x] = position.split('-');
  const swipeDirections = useMemo(() => getDefaultSwipeDirections(position), [position]);

  const heightIndex = useMemo(
    () => heights.findIndex((entry) => entry.id === item.id) || 0,
    [heights, item.id],
  );

  const toastsHeightBefore = useMemo(() => {
    return heights.reduce((acc, entry, idx) => {
      if (idx >= heightIndex) return acc;
      return acc + entry.height;
    }, 0);
  }, [heights, heightIndex]);

  const duration = useMemo(
    () => item.duration || durationFromHost || TOAST_LIFETIME,
    [item.duration, durationFromHost],
  );
  const remainingTime = useRef(duration);
  const isDocumentHidden = useDocumentHidden();

  const offset = useMemo(() => heightIndex * GAP + toastsHeightBefore, [heightIndex, toastsHeightBefore]);
  offsetRef.current = offset;

  const deleteItem = useCallback(() => {
    setRemoved(true);
    setOffsetBeforeRemove(offsetRef.current);
    setHeights((prev) => prev.filter((entry) => entry.id !== item.id));
    setTimeout(() => {
      removeItem(item);
    }, TIME_BEFORE_UNMOUNT);
  }, [item, removeItem, setHeights]);

  // Trigger mount transition after initial layout pass
  useEffect(() => {
    setMounted(true);
  }, []);

  // Measure height whenever mounted or content changes (e.g., promise loading -> success)
  useLayoutEffect(() => {
    const node = itemRef.current;
    if (!node) return;
    const prevHeight = node.style.height;
    node.style.height = 'auto';
    const measured = node.getBoundingClientRect().height;
    node.style.height = prevHeight;

    setInitialHeight(measured);
    setHeights((prev) => {
      const existing = prev.find((entry) => entry.id === item.id);
      if (!existing) {
        return [{ id: item.id, height: measured, position }, ...prev];
      }
      if (existing.height === measured) return prev;
      return prev.map((entry) => (entry.id === item.id ? { ...entry, height: measured } : entry));
    });
  }, [item.id, item.title, item.description, item.type, item.jsx, position, setHeights]);

  // Handle imperative dismissal
  useEffect(() => {
    if (item.delete) {
      deleteItem();
    }
  }, [item.delete, deleteItem]);

  // Auto-dismiss timer with pause on hover/expand/interaction/tab-hidden
  useEffect(() => {
    if (item.promise && itemType === 'loading') return undefined;
    if (itemType === 'loading' || duration === Infinity) return undefined;

    let timeoutId;
    const pauseTimer = () => {
      if (lastCloseTimerStartTimeRef.current < closeTimerStartTimeRef.current) {
        const elapsed = Date.now() - closeTimerStartTimeRef.current;
        remainingTime.current = Math.max(0, remainingTime.current - elapsed);
      }
      lastCloseTimerStartTimeRef.current = Date.now();
    };

    const startTimer = () => {
      if (remainingTime.current === Infinity) return;
      closeTimerStartTimeRef.current = Date.now();
      timeoutId = setTimeout(() => {
        item.onAutoClose?.(item);
        deleteItem();
      }, remainingTime.current);
    };

    if (expanded || interacting || isDocumentHidden) {
      pauseTimer();
    } else {
      startTimer();
    }

    return () => clearTimeout(timeoutId);
  }, [expanded, interacting, item, itemType, duration, deleteItem, isDocumentHidden]);

  const handlePointerDown = (event) => {
    if (event.button === 2) return;
    if (!dismissible) return;
    dragStartTime.current = Date.now();
    setOffsetBeforeRemove(offsetRef.current);
    try {
      event.target.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic pointer events in automated browsers may not support capture.
    }
    if (event.target instanceof Element && (event.target.tagName === 'BUTTON' || event.target.closest('button'))) {
      return;
    }
    setSwiping(true);
    pointerStartRef.current = { x: event.clientX, y: event.clientY };
  };

  const handlePointerMove = (event) => {
    if (!pointerStartRef.current || !dismissible) return;
    const isHighlighted = (window.getSelection()?.toString().length || 0) > 0;
    if (isHighlighted) return;

    const yDelta = event.clientY - pointerStartRef.current.y;
    const xDelta = event.clientX - pointerStartRef.current.x;

    // Lock swipe axis via React state so the first pointermove locks axis without moving, matching source.
    if (!swipeDirection && (Math.abs(xDelta) > 1 || Math.abs(yDelta) > 1)) {
      setSwipeDirection(Math.abs(xDelta) > Math.abs(yDelta) ? 'x' : 'y');
    }

    const swipeAmount = { x: 0, y: 0 };
    const getDampening = (delta) => {
      const factor = Math.abs(delta) / 20;
      return 1 / (1.5 + factor);
    };

    if (swipeDirection === 'y') {
      if (swipeDirections.includes('top') || swipeDirections.includes('bottom')) {
        if (
          (swipeDirections.includes('top') && yDelta < 0) ||
          (swipeDirections.includes('bottom') && yDelta > 0)
        ) {
          swipeAmount.y = yDelta;
        } else {
          const damped = yDelta * getDampening(yDelta);
          swipeAmount.y = Math.abs(damped) < Math.abs(yDelta) ? damped : yDelta;
        }
      }
    } else if (swipeDirection === 'x') {
      if (swipeDirections.includes('left') || swipeDirections.includes('right')) {
        if (
          (swipeDirections.includes('left') && xDelta < 0) ||
          (swipeDirections.includes('right') && xDelta > 0)
        ) {
          swipeAmount.x = xDelta;
        } else {
          const damped = xDelta * getDampening(xDelta);
          swipeAmount.x = Math.abs(damped) < Math.abs(xDelta) ? damped : xDelta;
        }
      }
    }

    if (Math.abs(swipeAmount.x) > 0 || Math.abs(swipeAmount.y) > 0) {
      setSwiped(true);
    }

    itemRef.current?.style.setProperty('--swipe-amount-x', `${swipeAmount.x}px`);
    itemRef.current?.style.setProperty('--swipe-amount-y', `${swipeAmount.y}px`);
  };

  const handlePointerUp = () => {
    if (swipeOut || !dismissible) return;

    pointerStartRef.current = null;
    const swipeAmountX = Number(
      itemRef.current?.style.getPropertyValue('--swipe-amount-x').replace('px', '') || 0,
    );
    const swipeAmountY = Number(
      itemRef.current?.style.getPropertyValue('--swipe-amount-y').replace('px', '') || 0,
    );
    const elapsed = Math.max(1, Date.now() - (dragStartTime.current || Date.now()));
    const swipeAmount = swipeDirection === 'x' ? swipeAmountX : swipeAmountY;
    const velocity = Math.abs(swipeAmount) / elapsed;

    const directionAllowed =
      swipeDirection === 'x'
        ? swipeDirections.includes(swipeAmountX > 0 ? 'right' : 'left')
        : swipeDirections.includes(swipeAmountY > 0 ? 'bottom' : 'top');

    if (directionAllowed && (Math.abs(swipeAmount) >= SWIPE_THRESHOLD || velocity > VELOCITY_THRESHOLD)) {
      setOffsetBeforeRemove(offsetRef.current);
      if (swipeDirection === 'x') {
        setSwipeOutDirection(swipeAmountX > 0 ? 'right' : 'left');
      } else {
        setSwipeOutDirection(swipeAmountY > 0 ? 'down' : 'up');
      }
      setSwipeOut(true);
      setSwiping(false);
      item.onDismiss?.(item);
      deleteItem();
      return;
    }

    itemRef.current?.style.setProperty('--swipe-amount-x', '0px');
    itemRef.current?.style.setProperty('--swipe-amount-y', '0px');
    setSwiped(false);
    setSwiping(false);
    setSwipeDirection(null);
  };

  const frontToastHeight = heights[0]?.height || 0;
  const showIcon = Boolean(itemType || item.promise);
  const showClose = Boolean(closeButton && isStyled && !item.jsx);

  return (
    <li
      ref={itemRef}
      tabIndex={0}
      data-toast-item=""
      data-styled={String(isStyled)}
      data-mounted={String(mounted)}
      data-promise={String(Boolean(item.promise))}
      data-swiped={String(swiped)}
      data-removed={String(removed)}
      data-visible={String(isVisible)}
      data-y-position={y}
      data-x-position={x}
      data-index={index}
      data-front={String(isFront)}
      data-swiping={String(swiping)}
      data-dismissible={String(dismissible)}
      data-type={itemType || 'normal'}
      data-rich-colors={String(Boolean(richColors))}
      data-swipe-out={String(swipeOut)}
      data-swipe-direction={swipeOutDirection || undefined}
      data-expanded={String(Boolean(expanded || (expandByDefault && mounted)))}
      style={{
        '--index': index,
        '--toasts-before': index,
        '--z-index': items.length - index,
        '--offset': `${removed ? offsetBeforeRemove : offset}px`,
        '--initial-height': expandByDefault ? 'auto' : `${initialHeight}px`,
        '--front-toast-height': `${frontToastHeight}px`,
      }}
      onDragEnd={() => {
        setSwiping(false);
        setSwipeDirection(null);
        pointerStartRef.current = null;
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
    >
      {showClose ? (
        <button
          type="button"
          aria-label={t('ui.close-toast')}
          data-close-button=""
          onClick={() => {
            if (!dismissible) return;
            item.onDismiss?.(item);
            deleteItem();
          }}
        >
          <CloseIcon />
        </button>
      ) : null}

      {item.jsx ? (
        item.jsx
      ) : (
        <>
          {showIcon ? (
            <div data-icon="">
              {item.promise || itemType === 'loading' ? (
                <RadialSpinner visible={itemType === 'loading'} />
              ) : null}
              {itemType !== 'loading' ? <StatusIcon type={itemType} /> : null}
            </div>
          ) : null}

          <div data-content="">
            <div data-title="">
              {typeof item.title === 'function' ? item.title() : item.title}
            </div>
            {item.description ? (
              <div data-description="">
                {typeof item.description === 'function' ? item.description() : item.description}
              </div>
            ) : null}
          </div>

          {item.cancel ? (
            <button
              type="button"
              data-button=""
              data-cancel=""
              onClick={(event) => {
                if (!dismissible) return;
                item.cancel.onClick?.(event);
                deleteItem();
              }}
            >
              {item.cancel.label}
            </button>
          ) : null}

          {item.action ? (
            <button
              type="button"
              data-button=""
              data-action=""
              onClick={(event) => {
                item.action.onClick?.(event);
                if (event.defaultPrevented) return;
                deleteItem();
              }}
            >
              {item.action.label}
            </button>
          ) : null}
        </>
      )}
    </li>
  );
}

export function ToastHost({
  position = 'bottom-right',
  expand = false,
  richColors = false,
  closeButton = false,
  visibleToasts = VISIBLE_TOASTS_AMOUNT,
  duration = TOAST_LIFETIME,
}) {
  const [items, setItems] = useState([]);
  const [heights, setHeights] = useState([]);
  const [expanded, setExpanded] = useState(false);
  const [interacting, setInteracting] = useState(false);

  const listRef = useRef(null);
  const lastFocusedElementRef = useRef(null);
  const isFocusWithinRef = useRef(false);

  const [y, x] = position.split('-');

  const removeItem = useCallback((target) => {
    setItems((prev) => prev.filter((entry) => entry.id !== target.id));
  }, []);

  useEffect(() => {
    return notificationStore.subscribe((incoming) => {
      if (incoming.dismiss) {
        requestAnimationFrame(() => {
          setItems((prev) =>
            prev.map((entry) => (entry.id === incoming.id ? { ...entry, delete: true } : entry)),
          );
        });
        return;
      }

      setTimeout(() => {
        flushSync(() => {
          setItems((prev) => {
            const idx = prev.findIndex((entry) => entry.id === incoming.id);
            if (idx !== -1) {
              return [...prev.slice(0, idx), { ...prev[idx], ...incoming }, ...prev.slice(idx + 1)];
            }
            return [incoming, ...prev];
          });
        });
      });
    });
  }, []);

  // Collapse when toast count drops to 1 or fewer
  useEffect(() => {
    if (items.length <= 1) {
      setExpanded(false);
    }
  }, [items.length]);

  // Alt+T focuses and expands stack; Escape collapses and restores focus
  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.altKey && event.code === 'KeyT') {
        event.preventDefault();
        setExpanded(true);
        listRef.current?.focus();
        return;
      }
      if (event.code === 'Escape') {
        const inside =
          document.activeElement === listRef.current ||
          listRef.current?.contains(document.activeElement);
        if (inside || expanded) {
          setExpanded(false);
          if (lastFocusedElementRef.current instanceof HTMLElement) {
            lastFocusedElementRef.current.focus({ preventScroll: true });
            lastFocusedElementRef.current = null;
          } else if (document.activeElement instanceof HTMLElement && inside) {
            document.activeElement.blur();
          }
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [expanded]);

  return (
    <section
      aria-label={`${t('ui.notifications')} ${t('ui.hotkey-hint')}`}
      tabIndex={-1}
      aria-live="polite"
      aria-relevant="additions text"
      aria-atomic="false"
    >
      {items.length > 0 ? (
        <ol
          key={position}
          ref={listRef}
          tabIndex={-1}
          dir="ltr"
          data-toast-list=""
          data-theme="light"
          data-y-position={y}
          data-x-position={x}
          style={{
            '--front-toast-height': `${heights[0]?.height || 0}px`,
            '--width': `${TOAST_WIDTH}px`,
            '--gap': `${GAP}px`,
            '--offset-top': VIEWPORT_OFFSET,
            '--offset-right': VIEWPORT_OFFSET,
            '--offset-bottom': VIEWPORT_OFFSET,
            '--offset-left': VIEWPORT_OFFSET,
            '--mobile-offset-top': MOBILE_VIEWPORT_OFFSET,
            '--mobile-offset-right': MOBILE_VIEWPORT_OFFSET,
            '--mobile-offset-bottom': MOBILE_VIEWPORT_OFFSET,
            '--mobile-offset-left': MOBILE_VIEWPORT_OFFSET,
          }}
          onBlur={(event) => {
            if (isFocusWithinRef.current && !event.currentTarget.contains(event.relatedTarget)) {
              isFocusWithinRef.current = false;
              setExpanded(false);
              if (lastFocusedElementRef.current instanceof HTMLElement) {
                lastFocusedElementRef.current.focus({ preventScroll: true });
                lastFocusedElementRef.current = null;
              }
            }
          }}
          onFocus={(event) => {
            if (!isFocusWithinRef.current) {
              isFocusWithinRef.current = true;
              lastFocusedElementRef.current = event.relatedTarget;
            }
          }}
          onMouseEnter={() => setExpanded(true)}
          onMouseMove={() => setExpanded(true)}
          onMouseLeave={() => {
            if (!interacting) setExpanded(false);
          }}
          onDragEnd={() => setExpanded(false)}
          onPointerDown={() => setInteracting(true)}
          onPointerUp={() => setInteracting(false)}
        >
          {items.map((item, index) => (
            <ToastItem
              key={item.id}
              item={item}
              index={index}
              items={items}
              expanded={expanded}
              interacting={interacting}
              position={position}
              visibleToasts={visibleToasts}
              expandByDefault={expand}
              closeButton={closeButton}
              richColors={richColors}
              heights={heights}
              setHeights={setHeights}
              removeItem={removeItem}
              durationFromHost={duration}
            />
          ))}
        </ol>
      ) : null}
    </section>
  );
}
