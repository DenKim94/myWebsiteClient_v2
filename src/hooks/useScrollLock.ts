import { useLayoutEffect } from 'react';

/** Data attribute set on <html> while the page scroll is locked. */
const LOCK_ATTR = 'data-scroll-locked';

/**
 * Number of currently active locks (e.g. mobile menu, legal modal). The page is
 * pinned by the first lock and only released by the last unlock, so overlapping
 * locks cannot release the page early or save a wrong scroll position.
 */
let lockCount = 0;

/** Scroll position and inline styles saved by the first active lock. */
let saved: {
  scrollY: number;
  position: string;
  top: string;
  left: string;
  right: string;
  width: string;
  overflow: string;
} | null = null;

/**
 * Whether the page scroll is currently locked by {@link useScrollLock}. Scroll
 * listeners (e.g. the scroll spy) can use this to ignore the artificial scroll
 * jumps caused by locking/unlocking.
 */
export function isScrollLocked(): boolean {
  return document.documentElement.hasAttribute(LOCK_ATTR);
}

/** Pins the page at its current scroll position (first lock only). */
function lock(): void {
  lockCount += 1;
  if (lockCount > 1) return;

  const { body, documentElement: html } = document;
  saved = {
    scrollY: window.scrollY,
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
  body.style.top = `-${saved.scrollY}px`;
  body.style.left = '0';
  body.style.right = '0';
  body.style.width = '100%';
}

/** Releases the page and restores the scroll position (last unlock only). */
function unlock(): void {
  lockCount = Math.max(0, lockCount - 1);
  if (lockCount > 0 || !saved) return;

  const { body, documentElement: html } = document;
  body.style.position = saved.position;
  body.style.top = saved.top;
  body.style.left = saved.left;
  body.style.right = saved.right;
  body.style.width = saved.width;
  html.style.overflow = saved.overflow;
  window.scrollTo({ top: saved.scrollY, left: 0, behavior: 'instant' });
  html.removeAttribute(LOCK_ATTR);
  saved = null;
}

/**
 * Locks the page (background) scroll while `locked` is true and restores it —
 * including the exact scroll position — once it becomes false again. Used by
 * overlays such as the mobile menu and the legal modal; scroll containers
 * inside the overlay keep scrolling normally.
 *
 * `overflow: hidden` on <body> is not enough: here the viewport (not the body)
 * scrolls because <html> has its own overflow setting, and iOS Safari ignores
 * `overflow: hidden` for touch scrolling anyway. Therefore the body is pinned
 * with `position: fixed` at the current offset (`top: -scrollY`), which keeps the
 * page visually in place and leaves nothing to scroll. On unlock the styles are
 * removed and the previous position is restored instantly (bypassing the page's
 * `scroll-behavior: smooth`). Multiple simultaneous locks are reference-counted.
 *
 * Uses a layout effect so the unlock (and position restore) has completed before
 * regular effects run — callers can safely scroll/navigate in a `useEffect`
 * after closing.
 * @param locked Whether the background scroll should be locked.
 */
export function useScrollLock(locked: boolean): void {
  useLayoutEffect(() => {
    if (!locked) return;
    lock();
    return unlock;
  }, [locked]);
}
