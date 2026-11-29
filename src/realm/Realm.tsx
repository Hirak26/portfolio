// The realm as the visitor meets it: the 3D world on a canvas, and over it
// the title, a nameplate for every place, the page for whichever place the
// camera has flown to, the guide who walks them round, and the way back to
// the scroll.
//
// The world itself (three.js and everything built on it) is loaded only when
// this mounts, so visitors who get the scroll never download it.

import { useCallback, useEffect, useRef, useState } from 'react';
import { disclaimer, profile, realm } from '../content';
import type { PlaceId } from '../content';
import { Guide, type Manner } from '../guide/Guide';
import type { Quality } from '../system/capabilities';
import { debug } from '../system/debug';
import { releaseShutter } from '../system/shutter';
import { Workshop } from '../systems/Workshop';
import { systems } from '../systems/registry';
import type { World } from '../world/world';
import { PlacePanel } from './PlacePanel';
import './realm.css';

type Phase = 'raising' | 'risen';

const order = realm.map((place) => place.id);
const placeById = new Map(realm.map((place) => [place.id, place]));

// Worlds are built one at a time. If this component is mounted, unmounted and
// mounted again in quick succession (as React does in development), the first
// build must be fully out of the way before the second touches the canvas.
let building: Promise<void> = Promise.resolve();

export function Realm(props: {
  quality: Quality;
  /** False while the scroll is being read instead; the world stops drawing. */
  active: boolean;
  /** The visitor asked for the scroll, optionally at one place's entry. */
  onReadScroll(place?: PlaceId): void;
  /** The world could not be built on this device. */
  onFailed(): void;
}) {
  const { quality, active, onReadScroll, onFailed } = props;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const plateRefs = useRef(new Map<PlaceId, HTMLAnchorElement>());
  const worldRef = useRef<World | null>(null);
  const failedRef = useRef(onFailed);
  failedRef.current = onFailed;

  const [phase, setPhase] = useState<Phase>('raising');
  const [places, setPlaces] = useState<readonly PlaceId[]>([]);
  const [backend, setBackend] = useState<World['backend'] | null>(null);
  // True while the opening sequence is playing.
  const [opening, setOpening] = useState(true);
  // The place the camera has been sent to, if any.
  const [attending, setAttending] = useState<PlaceId | null>(null);
  // How the visitor chose to be shown round. Null while the choice is still
  // being put to them at the door; stills and tests go straight in, unguided.
  const [manner, setManner] = useState<Manner | null>(
    debug.guide === 'gate' ? null : (debug.guide ?? (debug.freezeAt !== undefined || debug.attend ? 'off' : null)),
  );
  // With a guide, the opening waits at its first instant until he begins to speak.
  const held = useRef(manner !== 'off');
  const [world, setWorld] = useState<World | null>(null);
  const [openingSkipped, setOpeningSkipped] = useState(false);
  // The place whose working system is open in the workshop, if any.
  const [working, setWorking] = useState<PlaceId | null>(debug.open && debug.attend && systems[debug.attend] ? debug.attend : null);
  /** A place asked for while the world was still being raised. */
  const wishedRef = useRef<PlaceId | null | undefined>(undefined);
  const workingRef = useRef(working);
  workingRef.current = working;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    let world: World | null = null;

    building = building
      .then(async () => {
        if (cancelled) return;
        const { createWorld } = await import('../world/world');
        if (cancelled) return;

        let spots = new Float32Array(0);
        let frames = 0;
        let wasOpening = true;
        const widths = new Map<PlaceId, number>();
        const placed: { left: number; right: number; top: number; bottom: number }[] = [];
        const PLATE_HEIGHT = 22;
        const STEM = 11;

        const built = await createWorld({
          canvas,
          quality,
          freezeAt: debug.freezeAt,
          attend: debug.attend,
          held: held.current,
          forceWebGL: debug.forceWebGL,
          onFrame() {
            const current = worldRef.current;
            if (!current) return;

            if (wasOpening && !current.opening) {
              wasOpening = false;
              setOpening(false);
            }

            // Move the nameplates by hand: going through React 60 times a second would be waste.
            if (spots.length !== current.places.length * 3) spots = new Float32Array(current.places.length * 3);
            current.locate(spots);

            // Nearest places first: they keep their plates low, and plates
            // further back are raised on longer stems until they clear them.
            placed.length = 0;
            const nearestFirst = current.places.map((_, i) => i).sort((a, b) => (spots[b * 3 + 1] as number) - (spots[a * 3 + 1] as number));
            for (const i of nearestFirst) {
              const id = current.places[i] as PlaceId;
              const plate = plateRefs.current.get(id);
              if (!plate) continue;
              const x = spots[i * 3] as number;
              const y = spots[i * 3 + 1] as number;
              const visible = spots[i * 3 + 2] as number;

              let lift = 0;
              if (visible > 0.01) {
                let width = widths.get(id);
                if (width === undefined) {
                  width = (plate.firstElementChild as HTMLElement | null)?.offsetWidth ?? 90;
                  if (width > 0) widths.set(id, width);
                }
                const half = (width || 90) / 2 + 3;
                for (let tries = 0; tries < 6; tries++) {
                  const bottom = y - STEM - lift;
                  const top = bottom - PLATE_HEIGHT;
                  const clash = placed.find((p) => x - half < p.right && x + half > p.left && top < p.bottom && bottom > p.top);
                  if (!clash) break;
                  lift = y - STEM - clash.top + 3;
                }
                const bottom = y - STEM - lift;
                placed.push({ left: x - half, right: x + half, top: bottom - PLATE_HEIGHT, bottom });
              }

              plate.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
              plate.style.setProperty('--lift', `${lift.toFixed(0)}px`);
              plate.style.opacity = visible.toFixed(2);
              plate.style.visibility = visible > 0.01 ? 'visible' : 'hidden';
            }
            // For stills: once a held moment has been drawn a few times over, it is ready to photograph.
            if (debug.freezeAt !== undefined && ++frames === 8 && !debug.later) releaseShutter();
          },
        });
        if (cancelled) {
          built.dispose();
          return;
        }
        world = built;
        worldRef.current = built;
        setWorld(built);
        setPlaces(built.places);
        setBackend(built.backend);
        setOpening(built.opening);
        // A place asked for before the world stood (a system opened early may send the visitor on) is gone to now.
        const wished = wishedRef.current;
        wishedRef.current = undefined;
        if (wished !== undefined && wished !== built.attending) {
          if (wished && built.opening) built.skipOpening();
          built.attend(wished);
        }
        setAttending(wished !== undefined ? wished : built.attending);
        setPhase('risen');
        console.info(`realm: ${built.backend}, ${quality.tier}; ${built.startup.map(([step, ms]) => `${step} ${ms} ms`).join(', ')}`);
      })
      .catch((error: unknown) => {
        console.error('The realm could not be raised; falling back to the scroll.', error);
        releaseShutter();
        if (!cancelled) failedRef.current();
      });

    return () => {
      cancelled = true;
      worldRef.current = null;
      setWorld(null);
      world?.dispose();
    };
  }, [quality]);

  // The world rests while the scroll is being read, and while a working system has the floor.
  useEffect(() => {
    worldRef.current?.setRunning(active && working === null);
  }, [active, phase, working]);

  /** Send the camera to a place (or, with null, back to the whole map). */
  const attend = useCallback((place: PlaceId | null) => {
    const world = worldRef.current;
    if (!world) {
      // The world is still being raised: remember the wish, and go there when it stands.
      wishedRef.current = place;
      setWorking(null);
      return;
    }
    // Choosing a place during the opening ends the opening.
    if (place && world.opening) world.skipOpening();
    world.attend(place);
    setAttending(place);
    setWorking(null);
  }, []);

  const skip = useCallback(() => {
    worldRef.current?.skipOpening();
    setOpening(false);
    setOpeningSkipped(true);
  }, []);

  // The pointer leans the camera, and shows a hand over anything that can be chosen.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onMove = (event: PointerEvent) => {
      const world = worldRef.current;
      if (!world) return;
      world.setPointer((event.clientX / window.innerWidth) * 2 - 1, (event.clientY / window.innerHeight) * 2 - 1);
      const box = canvas.getBoundingClientRect();
      canvas.style.cursor = world.pick(event.clientX - box.left, event.clientY - box.top) ? 'pointer' : '';
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, []);

  // Keys: Escape steps back, arrows walk from place to place, and any of the
  // usual "get on with it" keys ends the opening.
  useEffect(() => {
    if (!active) return;
    const onKey = (event: KeyboardEvent) => {
      const world = worldRef.current;
      if (!world || !world.begun || workingRef.current || event.metaKey || event.ctrlKey || event.altKey) return;
      const typing = event.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName);
      if (typing) return;
      if (world.opening && (event.key === 'Escape' || event.key === ' ' || event.key === 'Enter')) {
        // Leave Enter and Space alone when they are pressing a button.
        if (event.key !== 'Escape' && event.target instanceof HTMLElement && /^(BUTTON|A)$/.test(event.target.tagName)) return;
        event.preventDefault();
        skip();
      } else if (event.key === 'Escape' && world.attending) {
        attend(null);
      } else if ((event.key === 'ArrowRight' || event.key === 'ArrowLeft') && !world.opening) {
        const step = event.key === 'ArrowRight' ? 1 : -1;
        const at = world.attending ? order.indexOf(world.attending) : step > 0 ? -1 : 0;
        attend(order[(at + step + order.length) % order.length] as PlaceId);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, attend, skip]);

  const onCanvasClick = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const world = worldRef.current;
    if (!world) return;
    const box = event.currentTarget.getBoundingClientRect();
    const hit = world.pick(event.clientX - box.left, event.clientY - box.top);
    if (hit) attend(hit);
    // A click on open table steps back from a close-up.
    else if (world.attending) attend(null);
  };

  return (
    <div
      className="realm"
      data-phase={phase}
      data-opening={opening && phase === 'risen' ? '' : undefined}
      data-attending={attending ?? undefined}
      data-gate={manner === null ? '' : undefined}
      aria-hidden={!active}
    >
      <canvas ref={canvasRef} className="realm-canvas" aria-hidden="true" onClick={onCanvasClick} />

      <nav className="realm-plates" aria-label="Places on the map">
        {places.map((id) => {
          const place = placeById.get(id);
          if (!place) return null;
          return (
            <a
              key={id}
              className="plate"
              href={`#place-${id}`}
              ref={(node) => {
                if (node) plateRefs.current.set(id, node);
                else plateRefs.current.delete(id);
              }}
              onClick={(event) => {
                event.preventDefault();
                attend(id);
              }}
            >
              <span className="plate-name">{place.name}</span>
              <span className="plate-plain">{place.plain}</span>
            </a>
          );
        })}
      </nav>

      <header className="realm-title" inert={manner === null}>
        <p className="realm-house">{profile.house}</p>
        <h1>{profile.name}</h1>
        <p className="realm-styled">
          {profile.styledName}, {profile.titles.join(', ')}
        </p>
        <p className="realm-plain">{profile.plain}</p>
        <p className="realm-words">{profile.words}</p>
        <div className="realm-actions">
          <button type="button" className="realm-button" onClick={() => onReadScroll()}>
            Read the scroll
          </button>
          {opening && phase === 'risen' && (
            <button type="button" className="realm-button realm-skip" onClick={skip}>
              Skip the opening
            </button>
          )}
          <p className="realm-status" role="status">
            {phase === 'raising' ? 'Raising the realm…' : opening || manner !== 'off' ? '' : 'Choose any place on the map to visit it.'}
          </p>
        </div>
      </header>

      {attending && (
        <PlacePanel id={attending} onClose={() => attend(null)} onGo={attend} onReadScroll={(place) => onReadScroll(place)} onOpen={setWorking} />
      )}

      <Guide
        world={world}
        manner={manner}
        onManner={setManner}
        openingSkipped={openingSkipped}
        attending={attending}
        attend={attend}
        busy={working !== null}
        onReadScroll={() => onReadScroll()}
      />

      {working && (
        <Workshop
          place={working}
          placeName={placeById.get(working)?.name ?? ''}
          sound={manner === 'voice'}
          onClose={() => setWorking(null)}
          go={(place) => {
            setWorking(null);
            attend(place);
          }}
        />
      )}

      <footer className="realm-foot">
        <p>{disclaimer.split('. ').slice(0, 1).join('')}.</p>
        {backend && (
          <p className="realm-engine">
            Drawn live · {backend === 'webgpu' ? 'WebGPU' : 'WebGL 2'} · {quality.tier}
          </p>
        )}
      </footer>
    </div>
  );
}
