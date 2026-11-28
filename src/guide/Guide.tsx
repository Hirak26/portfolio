// The guide: the Three-Eyed Raven, who meets a visitor at the door, asks how
// they would like to be shown round, and then walks them through the realm
// place by place, speaking (or captioning) the passage for each.
//
// The realm tells this component what is happening (which place the camera is
// at, whether the opening is still running); the component decides what the
// guide says and when the tour moves on, and asks the realm to move.

import { useCallback, useEffect, useRef, useState } from 'react';
import { profile, realm } from '../content';
import type { PlaceId } from '../content';
import { narrator as character, type PassageId } from '../content/narration';
import { Emblem } from '../scroll/Emblem';
import { debug } from '../system/debug';
import { releaseShutter } from '../system/shutter';
import type { World } from '../world/world';
import { ARRIVAL, PAUSE, STOPS, nextStop, passageOf, tourMinutes } from './captions';
import { createNarrator, type Narrator } from './narrator';
import './guide.css';

/** How the visitor chose to be shown round. */
export type Manner = 'voice' | 'silent' | 'off';

/** The tour moves on by itself while it is running; paused, it waits; over, it has shown everything. */
type Tour = 'running' | 'paused' | 'over';

const nameOf = new Map(realm.map((place) => [place.id, place.name]));
const isStop = (id: PassageId | null): id is PlaceId => id !== null && id !== 'opening' && id !== 'farewell';
/** With ?trace, a running account of what the guide does, for checking a tour end to end. */
const trace = (...what: unknown[]) => {
  if (debug.trace) console.info(`guide ${(performance.now() / 1000).toFixed(1)}s:`, ...what);
};

export function Guide(props: {
  /** The world, once it has been built. */
  world: World | null;
  /** Null until the visitor has chosen at the door. */
  manner: Manner | null;
  onManner(manner: Manner): void;
  /** The visitor cut the opening short. */
  openingSkipped: boolean;
  /** The place the camera is at, if any. */
  attending: PlaceId | null;
  /** Send the camera (and the raven) to a place, or back to the whole map. */
  attend(place: PlaceId | null): void;
  /** Something else has the visitor's attention (a working system is open): the guide holds his tongue and the tour waits. */
  busy: boolean;
  onReadScroll(): void;
}) {
  const { world, manner, onManner, openingSkipped, attending, attend, busy, onReadScroll } = props;

  const [tour, setTour] = useState<Tour>('running');
  const [caption, setCaption] = useState<{ passage: PassageId; line: number } | null>(
    // (A still of the caption plate can ask for one line to be showing.)
    debug.caption ? { passage: debug.caption.passage as PassageId, line: debug.caption.line } : null,
  );
  // The passage the guide has in hand: being said, or paused part-way.
  const [inHand, setInHand] = useState<PassageId | null>(null);
  const [paused, setPaused] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [visited, setVisited] = useState<ReadonlySet<PlaceId>>(new Set());

  // The latest of everything, for callbacks that outlive a render.
  const live = useRef({ world, manner, tour, attending, attend, onManner, busy });
  live.current = { world, manner, tour, attending, attend, onManner, busy };

  const narratorRef = useRef<Narrator | null>(null);
  const started = useRef(false);
  const timers = useRef<{ arrival?: number; advance?: number; begin?: number }>({});
  /** The tour itself sent the camera back to the map (at its end); that is not the visitor stepping away. */
  const tourLeft = useRef(false);
  const lastStop = useRef<PlaceId | null>(null);

  const clear = (...names: (keyof typeof timers.current)[]) => {
    for (const name of names) {
      window.clearTimeout(timers.current[name]);
      timers.current[name] = undefined;
    }
  };

  /** Move the tour on from a stop: to the next place, or, after the last, back to the map for a parting word. */
  const advanceFrom = useCallback((stop: PlaceId | null) => {
    const next = nextStop(stop);
    trace('moving on from', stop ?? 'the door', 'to', next ?? 'the whole map');
    if (next) {
      live.current.attend(next);
      return;
    }
    if (live.current.attending) {
      // The parting word is said once the camera has pulled back (see the effect on `attending`).
      tourLeft.current = true;
      live.current.attend(null);
    } else {
      narratorRef.current?.play('farewell');
    }
  }, []);

  // The voice, made once.
  useEffect(() => {
    const narrator = createNarrator(
      {
        onStart(passage) {
          trace('begins', passage, 'with the world at', live.current.world?.time.toFixed(1));
          if (debug.trace === passage && passage !== 'farewell') window.setTimeout(releaseShutter, 4500);
          if (passage === 'opening') {
            clear('begin');
            live.current.world?.begin();
          }
        },
        onPassage(passage) {
          setInHand(passage);
        },
        onLine(passage, line) {
          if (line !== null) trace('line', line + 1, 'of', passage);
          setCaption(line === null ? null : { passage, line });
        },
        onEnd(passage) {
          trace('has said', passage, 'while at', live.current.attending ?? 'the whole map');
          if (passage === 'farewell') {
            setTour('over');
            if (debug.trace === 'farewell') window.setTimeout(releaseShutter, 600);
            return;
          }
          if (live.current.tour !== 'running') return;
          if (passage === 'opening') {
            advanceFrom(null);
          } else if (live.current.attending === passage) {
            // A breath at each place before moving on.
            timers.current.advance = window.setTimeout(() => {
              if (live.current.tour === 'running' && live.current.attending === passage) advanceFrom(passage);
            }, PAUSE * 1000);
          }
        },
        onBlocked() {
          trace('was refused sound, and carries on in captions');
          // Captions from here on, rather than asking and being refused at every passage;
          // the speaker button asks again, and a press of it is the gesture the browser wants.
          setBlocked(true);
          narratorRef.current?.setVoiced(false);
          live.current.onManner('silent');
        },
      },
      { voiced: false, base: import.meta.env.BASE_URL, rate: debug.haste },
    );
    narratorRef.current = narrator;
    return () => {
      clear('arrival', 'advance', 'begin');
      narrator.dispose();
      narratorRef.current = null;
    };
  }, [advanceFrom]);

  // The beginning: once the visitor has chosen and the world stands ready.
  useEffect(() => {
    const narrator = narratorRef.current;
    if (!world || manner === null || !narrator || started.current) return;
    started.current = true;
    if (manner === 'off') {
      setTour('paused');
      world.begin();
      return;
    }
    narrator.setVoiced(manner === 'voice');
    if (debug.freezeAt !== undefined) {
      // A still: the guide is present, but a tour cannot run on a stopped clock.
      setTour('paused');
      world.begin();
    } else if (world.opening) {
      // The opening is cut to the narration, so the clock starts when the voice does…
      narrator.prepare(STOPS[0] as PlaceId);
      narrator.play('opening');
      // …or shortly after, if the voice is slow to arrive.
      timers.current.begin = window.setTimeout(() => world.begin(), 2500);
    } else {
      // No opening to play (reduced motion): straight to the first place.
      world.begin();
      advanceFrom(null);
    }
  }, [world, manner, advanceFrom]);

  // The opening was cut short: so is what was being said over it, and the tour starts.
  useEffect(() => {
    if (!openingSkipped || !started.current) return;
    const narrator = narratorRef.current;
    if (narrator?.passage !== 'opening') return;
    narrator.stop();
    live.current.world?.begin();
    if (live.current.tour === 'running' && !live.current.attending) advanceFrom(null);
  }, [openingSkipped, advanceFrom]);

  // Wherever the camera goes, the guide speaks of it as the picture arrives.
  const previous = useRef<PlaceId | null>(null);
  useEffect(() => {
    const narrator = narratorRef.current;
    const was = previous.current;
    previous.current = attending;
    if (!narrator || !started.current || attending === was) return;
    trace('the camera is at', attending ?? 'the whole map', '; tour', live.current.tour);
    clear('arrival', 'advance');
    // (Nothing can be chosen before the clock runs, but a held clock would strand the visitor, so make sure.)
    live.current.world?.begin();
    if (attending) {
      lastStop.current = attending;
      setVisited((before) => new Set(before).add(attending));
      if (live.current.manner === 'off') return;
      narrator.stop();
      setPaused(false);
      narrator.prepare(attending);
      const next = nextStop(attending);
      timers.current.arrival = window.setTimeout(() => {
        narrator.play(attending);
        if (next) narrator.prepare(next);
      }, ARRIVAL * 1000);
    } else {
      if (isStop(narrator.passage)) narrator.stop();
      setPaused(false);
      if (tourLeft.current) {
        // The tour has shown its last place and come back to the map: a parting word.
        tourLeft.current = false;
        timers.current.arrival = window.setTimeout(() => narrator.play('farewell'), ARRIVAL * 1000);
      } else if (live.current.tour === 'running') {
        // The visitor stepped back to the map in mid-tour: the tour waits.
        setTour('paused');
      }
    }
  }, [attending]);

  // While he is speaking, his raven nods along.
  useEffect(() => {
    world?.setSpeaking(caption !== null && !paused);
  }, [world, caption, paused]);

  // While a working system is open the guide waits, and takes up where he left off when it closes.
  const waiting = useRef({ hushed: false, held: false });
  useEffect(() => {
    const narrator = narratorRef.current;
    if (!narrator || !started.current) return;
    if (busy) {
      clear('advance');
      if (narrator.passage && !narrator.paused) {
        narrator.pause();
        waiting.current.hushed = true;
      }
      if (live.current.tour === 'running') {
        waiting.current.held = true;
        setTour('paused');
      }
      return;
    }
    const { hushed, held } = waiting.current;
    waiting.current = { hushed: false, held: false };
    if (hushed) narrator.resume();
    if (held) {
      setTour('running');
      // If he had already finished with this place, the tour moves on after a breath.
      const here = live.current.attending;
      if (!narrator.passage && here) {
        timers.current.advance = window.setTimeout(() => {
          if (live.current.attending === here) advanceFrom(here);
        }, PAUSE * 1000);
      }
    }
  }, [busy, advanceFrom]);

  // A tab nobody is looking at does not get narrated to.
  useEffect(() => {
    let hushed = false;
    const onVisibility = () => {
      const narrator = narratorRef.current;
      if (!narrator) return;
      if (document.hidden && narrator.passage && !narrator.paused) {
        narrator.pause();
        hushed = true;
      } else if (!document.hidden && hushed) {
        hushed = false;
        narrator.resume();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  // ---- What the visitor can do ----------------------------------------------

  const choose = (choice: Manner) => {
    // Sound has to be asked for inside the click itself.
    if (choice === 'voice') narratorRef.current?.unlock();
    onManner(choice);
  };

  const toggleVoice = () => {
    const narrator = narratorRef.current;
    if (!narrator) return;
    const next: Manner = manner === 'voice' ? 'silent' : 'voice';
    if (next === 'voice') {
      setBlocked(false);
      narrator.unlock();
    }
    narrator.setVoiced(next === 'voice');
    onManner(next);
  };

  const togglePause = useCallback(() => {
    const narrator = narratorRef.current;
    if (!narrator) return;
    if (narrator.passage && !narrator.paused) {
      narrator.pause();
      setPaused(true);
      clear('advance');
      if (live.current.tour === 'running') setTour('paused');
      return;
    }
    if (narrator.passage && narrator.paused) {
      narrator.resume();
      setPaused(false);
      if (live.current.tour === 'paused') setTour('running');
      return;
    }
    // Nothing is being said: take the tour up where it was left, or start it again.
    clear('arrival', 'advance');
    if (live.current.tour === 'over') {
      setVisited(new Set());
      setTour('running');
      advanceFrom(null);
    } else {
      setTour('running');
      advanceFrom(live.current.attending ?? lastStop.current);
    }
  }, [advanceFrom]);

  const next = () => {
    const from = attending ?? lastStop.current;
    attend(nextStop(from) ?? (STOPS[0] as PlaceId));
  };

  const dismiss = () => {
    clear('arrival', 'advance');
    narratorRef.current?.stop();
    setPaused(false);
    setTour('paused');
    onManner('off');
  };

  const summon = () => {
    const narrator = narratorRef.current;
    if (!narrator) return;
    narrator.unlock();
    narrator.setVoiced(true);
    setBlocked(false);
    onManner('voice');
    if (attending) narrator.play(attending);
  };

  // Space pauses and resumes, once the opening (which Space skips) is over. M turns the voice on and off.
  useEffect(() => {
    if (manner === null || manner === 'off') return;
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(event.target.tagName)) return;
      if (event.key === ' ' && !live.current.world?.opening && !live.current.busy) {
        event.preventDefault();
        togglePause();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [manner, togglePause]);

  // ---- The door ---------------------------------------------------------------

  if (manner === null) {
    return (
      <div className="gate" role="dialog" aria-modal="true" aria-labelledby="gate-name">
        <div className="gate-card">
          <Emblem className="gate-sigil" />
          <p className="gate-house">{profile.house}</p>
          <p className="gate-name" id="gate-name">
            {profile.name}
          </p>
          <p className="gate-plain">{profile.plain}</p>
          <p className="gate-invitation">{character.invitation}</p>
          <div className="gate-choices">
            <button type="button" className="realm-button gate-choice" autoFocus onClick={() => choose('voice')}>
              Enter with his voice
              <span>Sound on</span>
            </button>
            <button type="button" className="realm-button gate-choice" onClick={() => choose('silent')}>
              Enter in silence
              <span>Captions only</span>
            </button>
          </div>
          <p className="gate-note">
            Every word is captioned either way. The tour runs about {tourMinutes()} minutes; pause it, skip ahead or leave it whenever you
            like.
          </p>
          <p className="gate-others">
            <button type="button" onClick={() => choose('off')}>
              Explore without a guide
            </button>
            <span aria-hidden="true">·</span>
            <button type="button" onClick={onReadScroll}>
              Read the plain résumé
            </button>
          </p>
        </div>
      </div>
    );
  }

  // ---- Dismissed: only a way to call him back -----------------------------------

  if (manner === 'off') {
    if (!world) return null;
    return (
      <div className="guide guide-away">
        <button type="button" className="guide-summon" onClick={summon}>
          <RavenMark />
          Call the raven
        </button>
      </div>
    );
  }

  // ---- The guide, speaking ------------------------------------------------------

  const said = caption ? passageOf(caption.passage)?.lines[caption.line]?.text : undefined;
  const idle = inHand === null && !said;
  const hint = !world
    ? 'The hall is being lit…'
    : idle && tour === 'paused' && visited.size > 0 && visited.size < STOPS.length
      ? 'The tour is paused.'
      : '';
  const at = attending ?? lastStop.current;
  const resumes = paused || idle;

  return (
    <section
      className="guide"
      aria-label={`Your guide, ${character.name}`}
      data-speaking={said ? '' : undefined}
      data-idle={idle && !hint ? '' : undefined}
    >
      <p className="guide-who">
        <RavenMark />
        <span>{character.name}</span>
      </p>
      <p className="guide-line" aria-live={manner === 'silent' ? 'polite' : 'off'}>
        {said ?? <span className="guide-hint">{hint}</span>}
      </p>
      {blocked && manner === 'silent' && <p className="guide-note">Your browser kept the sound off. Press the speaker to turn it on.</p>}
      <div className="guide-controls">
        <button type="button" onClick={togglePause} aria-label={resumes ? (tour === 'over' && idle ? 'Take the tour again' : 'Resume') : 'Pause'}>
          {resumes ? <PlayIcon /> : <PauseIcon />}
        </button>
        <button type="button" onClick={next} aria-label="Next place" disabled={!world}>
          <NextIcon />
        </button>
        <button
          type="button"
          onClick={toggleVoice}
          aria-label={manner === 'voice' ? 'Turn his voice off (captions stay)' : 'Turn his voice on'}
          aria-pressed={manner === 'voice'}
        >
          {manner === 'voice' ? <SoundIcon /> : <MutedIcon />}
        </button>
        <button type="button" onClick={dismiss} aria-label="Send the guide away">
          <CloseIcon />
        </button>
      </div>
      <ol className="guide-stops" aria-label={at ? `${nameOf.get(at)}: stop ${STOPS.indexOf(at) + 1} of ${STOPS.length}` : `${STOPS.length} stops`}>
        {STOPS.map((stop) => (
          <li key={stop} data-state={stop === attending ? 'here' : visited.has(stop) ? 'seen' : undefined} title={nameOf.get(stop)} />
        ))}
      </ol>
    </section>
  );
}

// ---- Marks, drawn here rather than borrowed ----------------------------------------

/** A raven's head in profile, with its third eye. */
function RavenMark() {
  return (
    <svg className="raven-mark" viewBox="0 0 32 32" aria-hidden="true">
      <path d="M4 17 L15 13 C16 7 22 4 27 8 C30 11 29 18 25 22 C22 26 16 28 11 28 C13 24 12 21 9 20 Z" fill="currentColor" />
      <circle cx="21.5" cy="12" r="1.6" className="raven-eye" />
      <circle cx="24.6" cy="8.6" r="1.1" className="raven-eye" />
    </svg>
  );
}

const icon = { viewBox: '0 0 20 20', 'aria-hidden': true, focusable: false } as const;
const PauseIcon = () => (
  <svg {...icon}>
    <path d="M5 3.5h3.4v13H5zM11.6 3.5H15v13h-3.4z" fill="currentColor" />
  </svg>
);
const PlayIcon = () => (
  <svg {...icon}>
    <path d="M5.5 3.2 16 10 5.5 16.8z" fill="currentColor" />
  </svg>
);
const NextIcon = () => (
  <svg {...icon}>
    <path d="M3.5 3.6 12 10l-8.5 6.4zM13.4 3.6h3v12.8h-3z" fill="currentColor" />
  </svg>
);
const SoundIcon = () => (
  <svg {...icon}>
    <path d="M2.5 7.4h3.2L10 3.6v12.8L5.7 12.6H2.5z" fill="currentColor" />
    <path d="M12.6 6.6a4.6 4.6 0 0 1 0 6.8M14.8 4.2a8 8 0 0 1 0 11.6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);
const MutedIcon = () => (
  <svg {...icon}>
    <path d="M2.5 7.4h3.2L10 3.6v12.8L5.7 12.6H2.5z" fill="currentColor" />
    <path d="m12.8 7.4 5 5.2M17.8 7.4l-5 5.2" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);
const CloseIcon = () => (
  <svg {...icon}>
    <path d="m4.5 4.5 11 11M15.5 4.5l-11 11" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
  </svg>
);
