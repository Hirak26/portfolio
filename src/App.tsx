// Decides what a visitor gets. Everyone has the scroll: it is in the HTML
// before any script runs. Devices that can carry it get the realm over the
// top, and can go back and forth between the two.

import { useCallback, useEffect, useRef, useState } from 'react';
import { realm as places } from './content';
import type { PlaceId } from './content';
import { Realm } from './realm/Realm';
import { Scroll } from './scroll/Scroll';
import { chooseQuality, qualityFor, readSignals, type Quality } from './system/capabilities';
import { debug } from './system/debug';
import { releaseShutter } from './system/shutter';
import { systems } from './systems/registry';
import { Workshop } from './systems/Workshop';

type Mode = 'scroll' | 'realm';

export function App() {
  // The first render must match the prerendered page exactly: scroll only.
  const [quality, setQuality] = useState<Quality | null>(null);
  const [mode, setMode] = useState<Mode>('scroll');
  // Once raised, the realm stays mounted (paused while the scroll is read) so returning to it is instant.
  const [raised, setRaised] = useState(false);
  const [failed, setFailed] = useState(false);
  const jumpTo = useRef<string | null>(null);
  // The place whose working system is open over the scroll, if any. (The realm keeps its own.)
  const [working, setWorking] = useState<PlaceId | null>(null);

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
        // Nothing more is coming: a still of the scroll can be taken now. (Unless something on it is to say when.)
        if (!debug.later) releaseShutter();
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

  // For stills: `?mode=scroll&at=<place>&open` opens that place's system over the scroll. (After the first
  // render, which must match the page as it was written out ahead of time.)
  useEffect(() => {
    if (debug.mode === 'scroll' && debug.open && debug.attend && systems[debug.attend]) setWorking(debug.attend);
  }, []);

  /** From a system open over the scroll: close it, and go to a place's entry in the scroll's chart. */
  const goTo = useCallback((place: PlaceId) => {
    setWorking(null);
    // (Once the workshop has let go of the page's scrolling.)
    requestAnimationFrame(() => document.getElementById(`place-${place}`)?.scrollIntoView({ block: 'start' }));
  }, []);

  const realmFailed = useCallback(() => {
    setFailed(true);
    setMode('scroll');
  }, []);

  const canEnter = quality !== null && quality.tier !== 'scroll' && !failed;

  return (
    <>
      <Scroll onOpen={setWorking} resting={working !== null} />
      {mode === 'scroll' && working && (
        <Workshop
          place={working}
          placeName={places.find((place) => place.id === working)?.name ?? ''}
          over="scroll"
          sound={false}
          go={goTo}
          onClose={() => setWorking(null)}
        />
      )}
      {mode === 'scroll' && canEnter && (
        <button
          type="button"
          className="enter-realm"
          onClick={() => {
            setWorking(null);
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
