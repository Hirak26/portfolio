// A hook for the screenshot tool. A headless browser photographs a page when
// its load event fires; a page opened with `?hold=<id>` uses this to postpone
// that until it says it is ready (see shutterHold in vite.config.ts). Without
// the parameter, both functions do nothing.

const id = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('hold');
let pending: HTMLImageElement | null = null;

/** Call as early as possible, before the page finishes loading. */
export function holdShutter(): void {
  if (!id || !/^[\w-]+$/.test(id) || pending) return;
  // An image still downloading keeps the load event from firing.
  pending = new Image();
  pending.src = `/__hold/${id}`;
}

/** Call when the page is in the state that should be photographed. */
export function releaseShutter(): void {
  if (!pending) return;
  pending = null;
  void fetch(`/__release/${id}`).catch(() => undefined);
}
