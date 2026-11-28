// Decides what a visitor gets. Everyone has the scroll: it is in the HTML
// before any script runs. Devices that can carry it get the realm over the
// top, and can go back and forth between the two.

import { useCallback, useEffect, useRef, useState } from 'react';
import type { PlaceId } from './content';
import { Realm } from './realm/Realm';
import { Scroll } from './scroll/Scroll';
import { chooseQuality, qualityFor, readSignals, type Quality } from './system/capabilities';
import { debug } from './system/debug';
import { releaseShutter } from './system/shutter';

type Mode = 'scroll' | 'realm';

export function App() {
  // The first render must match the prerendered page exactly: scroll only.
  const [quality, setQuality] = useState<Quality | null>(null);
  const [mode, setMode] = useState<Mode>('scroll');
  // Once raised, the realm stays mounted (paused while the scroll is read) so returning to it is instant.
  const [raised, setRaised] = useState(false);
  const [failed, setFailed] = useState(false);
  const jumpTo = useRef<string | null>(null);

  useEffect(() => {
    let live = true;
    void readSignals().then((signals) => {
      if (!live) return;
      const found = debug.tier ? qualityFor(debug.tier, signals.reducedMotion) : chooseQuality(signals);
      setQuality(found);
      // Straight into the realm where it starts promptly. Where it would be
      // slow, the visitor gets the scroll and a button, unless they have asked.
      const wantsRealm = debug.mode === 'realm' || (debug.mode === undefined && !found.slowToStart);
      if (found.tier !== 'scroll' && wantsRealm) {
        setRaised(true);
        setMode('realm');
      } else {
        // Nothing more is coming: a still of the scroll can be taken now.
        releaseShutter();
      }
    });
    return () => {
      live = false;
    };
  }, []);

  // Tell the stylesheet which of the two is showing. Until the device has
  // been sized up, the guess made in index.html stands.
  useEffect(() => {
    if (!quality) return;
    if (mode === 'realm') document.documentElement.dataset.mode = 'realm';
    else delete document.documentElement.dataset.mode;

    if (mode === 'scroll' && jumpTo.current) {
      document.getElementById(jumpTo.current)?.scrollIntoView({ block: 'start' });
      jumpTo.current = null;
    }
  }, [mode, quality]);

  const readScroll = useCallback((place?: PlaceId) => {
    jumpTo.current = place ? `place-${place}` : null;
    if (!place) window.scrollTo(0, 0);
    setMode('scroll');
  }, []);

  const realmFailed = useCallback(() => {
    setFailed(true);
    setMode('scroll');
  }, []);

  const canEnter = quality !== null && quality.tier !== 'scroll' && !failed;

  return (
    <>
      <Scroll />
      {mode === 'scroll' && canEnter && (
        <button
          type="button"
          className="enter-realm"
          onClick={() => {
            setRaised(true);
            setMode('realm');
          }}
        >
          Enter the realm
          {quality.slowToStart && <span className="enter-note">slow to start in this browser</span>}
        </button>
      )}
      {raised && quality && !failed && (
        <Realm quality={quality} active={mode === 'realm'} onReadScroll={readScroll} onFailed={realmFailed} />
      )}
    </>
  );
}
