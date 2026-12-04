import { useLayoutEffect } from 'react';

/** Data attribute set on <html> while the page scroll is locked. */
const LOCK_ATTR = 'data-scroll-locked';

/**
 * Whether the page scroll is currently locked by {@link useScrollLock}. Scroll
 * listeners (e.g. the scroll spy) can use this to ignore the artificial scroll
 * jumps caused by locking/unlocking.
 */
export function isScrollLocked(): boolean {
  return document.documentElement.hasAttribute(LOCK_ATTR);
}

/**
 * Locks the page (background) scroll while `locked` is true and restores it —
 * including the exact scroll position — once it becomes false again.
 *
 * `overflow: hidden` on <body> is not enough: here the viewport (not the body)
 * scrolls because <html> has its own overflow setting, and iOS Safari ignores
 * `overflow: hidden` for touch scrolling anyway. Therefore the body is pinned
 * with `position: fixed` at the current offset (`top: -scrollY`), which keeps the
 * page visually in place and leaves nothing to scroll. On unlock the styles are
 * removed and the previous position is restored instantly (bypassing the page's
 * `scroll-behavior: smooth`).
 *
 * Uses a layout effect so the unlock (and position restore) has completed before
 * regular effects run — callers can safely scroll/navigate in a `useEffect`
 * after closing.
 * @param locked Whether the background scroll should be locked.
 */
export function useScrollLock(locked: boolean): void {
  useLayoutEffect(() => {
    if (!locked) return;

    const { body, documentElement: html } = document;
    const scrollY = window.scrollY;
    const previous = {
      position: body.style.position,
      top: body.style.top,
      left: body.style.left,
      right: body.style.right,
      width: body.style.width,
      overflow: html.style.overflow,
    };

    html.setAttribute(LOCK_ATTR, '');
    html.style.overflow = 'hidden';
    body.style.position = 'fixed';
    body.style.top = `-${scrollY}px`;
    body.style.left = '0';
    body.style.right = '0';
    body.style.width = '100%';

    return () => {
      body.style.position = previous.position;
      body.style.top = previous.top;
      body.style.left = previous.left;
      body.style.right = previous.right;
      body.style.width = previous.width;
      html.style.overflow = previous.overflow;
      window.scrollTo({ top: scrollY, left: 0, behavior: 'instant' });
      html.removeAttribute(LOCK_ATTR);
    };
  }, [locked]);
}
