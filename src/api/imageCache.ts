import { imageUrl } from './apiClient';

/**
 * In-memory cache of backend images. Fetched binaries are stored as object URLs
 * and de-duplicated by file name (+ content version), so an image is downloaded
 * from the backend at most once per session — fulfilling the requirement to
 * cache backend images to optimize runtime performance. HTTP-level caching
 * (long-lived Cache-Control headers from the server) provides a second,
 * persistent layer.
 */
const cache = new Map<string, Promise<string>>();

/**
 * Object URLs of images whose download has already completed, by cache key.
 * Lets components render a cached image synchronously on mount (no one-frame
 * flash of the loading placeholder), e.g. when switching slider photos that
 * were preloaded.
 */
const resolved = new Map<string, string>();

/** Network priority hint for an image request (Fetch Priority API). */
export type ImagePriority = 'high' | 'low' | 'auto';

/**
 * Builds the cache key of an image: its file name plus the optional content
 * version, so a new version is treated as a different image.
 */
function cacheKey(name: string, version?: string): string {
  return version ? `${name}?v=${version}` : name;
}

/**
 * Returns a (cached) object URL for a backend image. Concurrent requests for the
 * same image share a single fetch. The cache is keyed by name **and** version, so
 * a new content version (see `Portfolio.imageVersions`) is fetched fresh instead
 * of returning the previously cached binary.
 * @param name File name of the image (as referenced by the database).
 * @param version Optional content-version token appended to the request URL.
 * @param priority Optional network priority hint (only applied to a new fetch;
 *   an already running request for the same image is reused as is).
 */
export function getCachedImage(
  name: string,
  version?: string,
  priority: ImagePriority = 'auto',
): Promise<string> {
  const key = cacheKey(name, version);
  const existing = cache.get(key);
  if (existing) return existing;

  // `priority` is a hint; browsers without Fetch Priority support ignore it.
  const init = { priority } as RequestInit;
  const promise = fetch(imageUrl(name, version), init)
    .then((response) => {
      if (!response.ok) throw new Error(`Image "${name}" failed to load (HTTP ${response.status})`);
      return response.blob();
    })
    .then((blob) => {
      const url = URL.createObjectURL(blob);
      resolved.set(key, url);
      return url;
    })
    .catch((error: unknown) => {
      // Remove the failed entry so a later attempt can retry.
      cache.delete(key);
      throw error;
    });

  cache.set(key, promise);
  return promise;
}

/**
 * Returns the object URL of an image that has already finished loading, or
 * `null` when it has not been requested yet or is still in flight.
 * @param name File name of the image.
 * @param version Optional content-version token.
 */
export function peekCachedImage(name: string, version?: string): string | null {
  return resolved.get(cacheKey(name, version)) ?? null;
}

/**
 * Preloads images into the cache in the background, one after another in the
 * given order (so the first image is ready first), with low network priority so
 * the preload never competes with visible, critical images. Errors are ignored
 * — a failed image is simply fetched again on demand when it is displayed.
 * @param names File names to preload, in the desired order.
 * @param versions Content-version tokens by file name (`Portfolio.imageVersions`).
 */
export async function preloadImages(
  names: readonly string[],
  versions: Readonly<Record<string, string>> = {},
): Promise<void> {
  for (const name of names) {
    try {
      await getCachedImage(name, versions[name], 'low');
    } catch {
      /* ignore — loaded again on demand */
    }
  }
}

/**
 * Runs `task` once the page has finished loading and the browser is idle, so
 * background work (e.g. image preloading) starts after the critical content.
 * @returns A cancel function (no-op once the task has started).
 */
export function runWhenIdle(task: () => void): () => void {
  let cancelled = false;
  let idleHandle: number | undefined;
  let timeoutHandle: number | undefined;

  const schedule = () => {
    if (cancelled) return;
    if (typeof window.requestIdleCallback === 'function') {
      idleHandle = window.requestIdleCallback(() => !cancelled && task(), { timeout: 2000 });
    } else {
      timeoutHandle = window.setTimeout(() => !cancelled && task(), 200);
    }
  };

  if (document.readyState === 'complete') schedule();
  else window.addEventListener('load', schedule, { once: true });

  return () => {
    cancelled = true;
    window.removeEventListener('load', schedule);
    if (idleHandle !== undefined) window.cancelIdleCallback?.(idleHandle);
    if (timeoutHandle !== undefined) window.clearTimeout(timeoutHandle);
  };
}

/** Clears the image cache and revokes object URLs (e.g. for tests). */
export async function clearImageCache(): Promise<void> {
  for (const promise of cache.values()) {
    try {
      const url = await promise;
      URL.revokeObjectURL(url);
    } catch {
      /* ignore */
    }
  }
  cache.clear();
  resolved.clear();
}
