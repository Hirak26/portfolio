// The workshop: the frame a working system is shown in. It opens over the
// realm from a place's page, or over the scroll from its chart of the realm,
// loads the system, and closes on Escape.

import { Suspense, lazy, useEffect, useMemo, useRef } from 'react';
import type { PlaceId } from '../content';
import { systems, type SystemProps } from './registry';
import './workshop.css';

export function Workshop(props: { place: PlaceId; placeName: string; over?: 'realm' | 'scroll'; onClose(): void } & SystemProps) {
  const { place, placeName, over = 'realm', onClose, sound, go } = props;
  const system = systems[place];
  const Running = useMemo(() => (system ? lazy(system.load) : null), [system]);
  const close = useRef<HTMLButtonElement>(null);

  // Where the visitor was before it opened is where they are put back when it closes.
  useEffect(() => {
    const before = document.activeElement;
    return () => {
      if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
    };
  }, []);

  // Over the scroll, the page behind must not scroll while the workshop has the screen.
  useEffect(() => {
    if (over !== 'scroll') return;
    const root = document.documentElement;
    const was = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => {
      root.style.overflow = was;
    };
  }, [over]);

  useEffect(() => {
    close.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // This Escape closes the workshop and nothing else (the realm would otherwise step back from the place too).
      event.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  if (!system || !Running) return null;
  return (
    <div className="workshop" data-over={over} role="dialog" aria-modal="true" aria-labelledby="workshop-title">
      <div className="workshop-frame">
        <header className="workshop-head">
          <div>
            <p className="workshop-plain">
              {placeName} · {system.plain}
            </p>
            <h2 id="workshop-title">{system.name}</h2>
          </div>
          <button type="button" className="workshop-close" onClick={onClose} ref={close}>
            {over === 'scroll' ? 'Back to the scroll' : `Back to ${placeName}`}
          </button>
        </header>
        <div className="workshop-body">
          <Suspense fallback={<p className="workshop-wait">Lighting the beacons…</p>}>
            <Running sound={sound} over={over} {...(go ? { go } : {})} />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
