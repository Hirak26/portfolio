// The workshop: the frame a working system is shown in. It opens over the
// realm from a place's page, loads the system, and closes on Escape.

import { Suspense, lazy, useEffect, useMemo, useRef } from 'react';
import type { PlaceId } from '../content';
import { systems, type SystemProps } from './registry';
import './workshop.css';

export function Workshop(props: { place: PlaceId; placeName: string; onClose(): void } & SystemProps) {
  const { place, placeName, onClose, sound, go } = props;
  const system = systems[place];
  const Running = useMemo(() => (system ? lazy(system.load) : null), [system]);
  const close = useRef<HTMLButtonElement>(null);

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
    <div className="workshop" role="dialog" aria-modal="true" aria-labelledby="workshop-title">
      <div className="workshop-frame">
        <header className="workshop-head">
          <div>
            <p className="workshop-plain">
              {placeName} · {system.plain}
            </p>
            <h2 id="workshop-title">{system.name}</h2>
          </div>
          <button type="button" className="workshop-close" onClick={onClose} ref={close}>
            Back to {placeName}
          </button>
        </header>
        <div className="workshop-body">
          <Suspense fallback={<p className="workshop-wait">Lighting the beacons…</p>}>
            <Running sound={sound} {...(go ? { go } : {})} />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
