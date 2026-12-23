/**
 * A tab opened before a release still asks for the route files that release deleted. Vite
 * reports each failed import as `vite:preloadError` (main.tsx listens); one reload fetches the
 * new index.html and the files it names.
 */
const LAST_RELOAD_KEY = "ictrl:stale-chunk-reload";
/** A second failure this soon after a reload is not a new release: reloading again would loop. */
const RELOAD_WINDOW_MS = 60_000;

let reloading = false;

/** True once a reload is on its way, so the error boundary keeps the wait on screen. */
export function isReloadingForNewRelease(): boolean {
  return reloading;
}

export function reloadForNewRelease(reload: () => void): void {
  // Offline, a reload would swap the app for the browser's own error page.
  if (!navigator.onLine) return;
  try {
    const last = Number(window.sessionStorage.getItem(LAST_RELOAD_KEY));
    if (Date.now() - last < RELOAD_WINDOW_MS) return;
    window.sessionStorage.setItem(LAST_RELOAD_KEY, String(Date.now()));
  } catch {
    // No storage means no memory of the last reload, so nothing would stop a loop.
    return;
  }
  reloading = true;
  reload();
}
