// The realm as the visitor meets it: the 3D world on a canvas, and over it
// the title, a nameplate for every place, and the way back to the scroll.
//
// The world itself (three.js and everything built on it) is loaded only when
// this mounts, so visitors who get the scroll never download it.

import { useEffect, useRef, useState } from 'react';
import { disclaimer, profile, realm } from '../content';
import type { PlaceId } from '../content';
import type { Quality } from '../system/capabilities';
import { debug } from '../system/debug';
import { releaseShutter } from '../system/shutter';
import type { World } from '../world/world';
import './realm.css';

type Phase = 'raising' | 'risen';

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
        const widths = new Map<PlaceId, number>();
        const placed: { left: number; right: number; top: number; bottom: number }[] = [];
        const PLATE_HEIGHT = 22;
        const STEM = 11;
        const built = await createWorld({
          canvas,
          quality,
          freezeAt: debug.freezeAt,
          forceWebGL: debug.forceWebGL,
          onFrame() {
            const current = worldRef.current;
            if (!current) return;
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
            if (debug.freezeAt !== undefined && ++frames === 8) releaseShutter();
          },
        });
        if (cancelled) {
          built.dispose();
          return;
        }
        world = built;
        worldRef.current = built;
        setPlaces(built.places);
        setBackend(built.backend);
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
      world?.dispose();
    };
  }, [quality]);

  useEffect(() => {
    worldRef.current?.setRunning(active);
  }, [active, phase]);

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      worldRef.current?.setPointer((event.clientX / window.innerWidth) * 2 - 1, (event.clientY / window.innerHeight) * 2 - 1);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, []);

  return (
    <div className="realm" data-phase={phase} aria-hidden={!active}>
      <canvas ref={canvasRef} className="realm-canvas" aria-hidden="true" />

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
                onReadScroll(id);
              }}
            >
              <span className="plate-name">{place.name}</span>
              <span className="plate-plain">{place.plain}</span>
            </a>
          );
        })}
      </nav>

      <header className="realm-title">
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
          <p className="realm-status" role="status">
            {phase === 'raising' ? 'Raising the realm…' : 'Every place on the map opens its page in the scroll.'}
          </p>
        </div>
      </header>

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
