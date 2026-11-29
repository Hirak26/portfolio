// The raven: a question in, an answer out, and every fact in the answer a
// passage of the record, quoted and numbered.
//
// There is no language model here. A question is read in four steps:
//
//   1. It is cut into words (words.ts), and runs of words that name something
//      in the record (an employer, a project, a kind of role, a field of
//      skills, a place on the map) are recognised.
//   2. What is left is sorted into words that say what kind of question it is
//      ("degree", "contact"), words that are only scaffolding ("tell", "know"),
//      and words that must be looked for. A word the record lacks is mended if
//      it is plainly a misspelling, and otherwise noted as missing.
//   3. The memory (memory.ts) ranks the record's passages against the words to
//      look for.
//   4. An answer is put together from the passages found: a line of the
//      raven's own to say what he found, then the record's words, each with
//      its source.
//
// So he cannot say what is not written. He can fail to find what is, or
// misread a question; and where the record lacks a thing that was asked for,
// he says that it does.

import { roles as seats } from '../../content';
import type { PlaceId } from '../../content';
import {
  ALSO,
  AT_PRESENT,
  CUES,
  GREETING,
  HOW_TO_REACH,
  IN_THE_PAST,
  KIN,
  LEANS,
  LOOSE_FIELDS,
  NAMES,
  OF_HIMSELF,
  ON_THE_MAP,
  OPENERS,
  OUTSIDE,
  PHRASES,
  THANKS,
  UNWRITTEN,
  WEAK,
  type Cue,
} from './lexicon';
import { createMemory, termFor, type Hit, type Memory, type Wanted } from './memory';
import type { Archive, Passage, Topic } from './record';
import { wordsOf } from './words';

export interface Source {
  passage: Passage;
  /** The terms to mark in it: what the question asked after. */
  marks: string[];
  /** How well it matched, where it was found by search and not by name. */
  score: number | null;
}

export interface Line {
  /** How a quotation is led into: "At Mercor". */
  lead?: string;
  text: string;
  /** For a quotation: which source it is, counting from nought. */
  from?: number;
  quoted?: boolean;
}

/** What became of one word of the question. */
export interface Looked {
  word: string;
  /**
   * 'found' in the record; 'mended' from a misspelling and then found; 'kin', stood in for by words the record does
   * use; 'missing', asked after and not there; 'passed', not there and not what was asked after.
   */
  fate: 'found' | 'mended' | 'kin' | 'missing' | 'passed';
  /** For a mended or stood-in-for word: what was looked for in its place. */
  as?: string;
  /** For a word that was found: how rare it is in the record, from 0 (in every passage) to 1 (in one). */
  rarity?: number;
}

/** How a question was taken apart, for showing. */
export interface Working {
  /** Things of the record it named. */
  names: { name: string; kind: Topic['kind'] }[];
  /** Words that marked what kind of question it is. */
  marking: string[];
  words: Looked[];
  /** How many passages were there to search. */
  passages: number;
}

/** Told in full; told in part, with something asked for that the record lacks; met with silence; or a word about the raven himself. */
export type Manner = 'told' | 'partly' | 'silent' | 'greeting';

export interface Answer {
  asked: string;
  manner: Manner;
  /** How the question was read, in a few plain words. */
  read: string;
  lines: Line[];
  sources: Source[];
  /** What was asked after that the record does not hold, in the visitor's words. */
  silentOn: string[];
  /** Spellings the raven mended. */
  heard: { said: string; as: string }[];
  /** Where on the map the answer is told at length. */
  places: PlaceId[];
  working: Working;
}

export interface Raven {
  answer(asked: string): Answer;
  memory: Memory;
  passages: readonly Passage[];
}

/** A word of the question that must be looked for, and what became of it. */
interface Sought {
  raw: string;
  term: string;
  /** In the record; in the record once mended; stood in for by words that are; or not there. */
  kind: 'known' | 'kin' | 'lost';
  /** Where it stands in the question, from its first letter to past its last, to tell neighbours. */
  start: number;
  end: number;
  /** A thing known to be asked after that this record does not name: "Airflow". */
  outside: boolean;
  /** Written by the visitor with a capital, or a thing known to be asked after: its absence should be said. */
  marked: boolean;
  /** Standing where the thing asked after stands: after "know", "with", "is he a". */
  slot: boolean;
}

interface Reading {
  asked: string;
  lower: string;
  topics: Topic[];
  cues: Map<Cue, number>;
  sought: Sought[];
  /** Long enough to be a posting pasted in, not a question put. */
  long: boolean;
  /** Longer still: not a question at all, but a job posting pasted whole. */
  posting: boolean;
  /** The words that marked the kind of question, for a kind that can be narrowed by them ("hackathons"). */
  marking: { raw: string; term: string }[];
  heard: { said: string; as: string }[];
  /** The terms of the names that were recognised, to mark in what is shown. */
  named: string[];
}

/** The longest question read: room for a job posting pasted whole. What comes after is not read. */
export const LONGEST = 6000;
/** Past this many words, what was pasted is not a question but a posting, and is read as one. */
const POSTING = 60;

const and = (items: readonly string[]) => (items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);
const said = (word: string) => `“${word}”`;
const unique = <T>(items: readonly T[]) => [...new Set(items)];
const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const count = (n: number) => NUMBERS[n] ?? String(n);
const Count = (n: number) => count(n).replace(/^./, (letter) => letter.toUpperCase());
/** "a Data Engineer", "an AI/ML Software Engineer". */
const a = (name: string) => `${/^([AEIO]|ML\b|LLM\b)/.test(name) ? 'an' : 'a'} ${name}`;

/** How much of the record a kind of thing may be found on, when it is looked for by search. */
const isDeed = (passage: Passage) => (passage.shelf === 'experience' || passage.shelf === 'projects') && passage.id !== passage.of;

export function createRaven(archive: Archive): Raven {
  const memory = createMemory(archive.passages);
  const byId = new Map(archive.passages.map((passage) => [passage.id, passage]));
  const topicById = new Map(archive.topics.map((topic) => [topic.id, topic]));
  const keyOf = (text: string) =>
    wordsOf(text)
      .filter((word) => !word.stop)
      .map((word) => word.term);

  // The names things go by, longest first, so that "Purdue University Water Institute" is tried before "Purdue".
  const names = new Map<string, { key: string[]; topics: Set<string> }>();
  const call = (topic: string, name: string) => {
    const key = keyOf(name);
    if (key.length === 0) return;
    const entry = names.get(key.join(' ')) ?? { key, topics: new Set<string>() };
    entry.topics.add(topic);
    names.set(key.join(' '), entry);
  };
  for (const topic of archive.topics) call(topic.id, topic.name);
  for (const [topic, called] of Object.entries(NAMES)) if (topicById.has(topic)) for (const name of called) call(topic, name);
  for (const seat of seats) for (const name of [seat.title, ...seat.alsoKnownAs]) call(`role:${seat.id}`, name);
  const byLength = [...names.values()].sort((a, b) => b.key.length - a.key.length);

  const phrases = Object.entries(PHRASES)
    .map(([spoken, word]) => ({ key: keyOf(spoken), term: termFor(word) }))
    .sort((a, b) => b.key.length - a.key.length);

  const cues = new Map<string, Cue[]>();
  for (const [cue, words] of Object.entries(CUES) as [Cue, string][]) {
    for (const word of words.split(' ')) {
      const term = termFor(word);
      // ("role" and "roles" are one term, and mark a question once.)
      if (!cues.get(term)?.includes(cue)) cues.set(term, [...(cues.get(term) ?? []), cue]);
    }
  }
  const weak = new Set(WEAK.split(' ').map(termFor));
  const also = new Map(Object.entries(ALSO).map(([word, to]) => [termFor(word), keyOf(to).filter((term) => memory.knows(term))]));
  const kin = new Map(Object.entries(KIN).map(([word, to]) => [termFor(word), keyOf(to).filter((term) => memory.knows(term))]));
  const outside = new Set(
    OUTSIDE.split(' ')
      .map(termFor)
      .filter((term) => !memory.knows(term)),
  );
  /** Terms the record sets down as skills: in the chain, or in a project's list of what it was built with. */
  /** Each skill the record lists, as it is written there, with the words it is found by. (A one-letter skill, C or R, is left out: in a posting pasted whole, a lone letter is as likely "R&D".) */
  const listed = archive.passages
    .filter((passage) => passage.shelf === 'skills')
    .flatMap((passage) => passage.text.slice(passage.text.indexOf(':') + 1).match(/[^,()]+/g) ?? [])
    .map((name) => name.replace(/\.$/, '').trim())
    .filter((name) => name.length > 1)
    .map((name) => ({ name, terms: unique(keyOf(name)) }))
    .filter((skill) => skill.terms.length > 0);
  const skills = new Set(archive.passages.filter((passage) => passage.shelf === 'skills' || (passage.shelf === 'projects' && passage.id === passage.of)).flatMap((passage) => keyOf(passage.text)));
  /**
   * Terms that are names, and are written back with the record's capitals: a skill listed in one word
   * ("Terraform"), and any word the record's sentences capitalise in mid-flow ("Kafka"). A word that has a capital
   * only because it stands in a heading, or in a skill of several words ("ICS/OT Security"), is not one.
   */
  const proper = new Set<string>();
  for (const passage of archive.passages) {
    if (passage.shelf === 'skills' || (passage.shelf === 'projects' && passage.id === passage.of)) {
      // (A field's list follows its colon; a project's, the words "built with".)
      const list = passage.shelf === 'skills' ? passage.text.slice(passage.text.indexOf(':') + 1) : (passage.text.split(' built with ')[1] ?? '');
      for (const item of list.split(/[,()]/)) {
        const words = wordsOf(item).filter((word) => !word.stop);
        if (words.length === 1 && words[0]) proper.add(words[0].term);
      }
    } else if (passage.shelf === 'about' || passage.shelf === 'roles' || isDeed(passage)) {
      for (const word of wordsOf(passage.text)) {
        const before = passage.text.slice(0, word.start).trimEnd();
        if (!word.stop && word.raw[0] !== word.raw[0]?.toLowerCase() && before !== '' && !/[.:]$/.test(before)) proper.add(word.term);
      }
    }
  }
  const nameOf = (term: string) => {
    const written = memory.written(term);
    return /[A-Z0-9]/.test(written.slice(1)) || proper.has(term) ? written : written.toLowerCase();
  };
  /** A topic as it reads in the middle of a sentence. */
  const spoken = (topic: Topic) => topic.spoken ?? topic.name;
  /** How rare a word the record lacks altogether would be. */
  const rarest = memory.rarity('');
  /** And how rare a word that stands in one passage only is. */
  const once = Math.log(1 + (memory.size - 0.5) / 1.5);

  const contact = byId.get('contact');

  function read(asked: string): Reading {
    const text = asked.trim().replace(/\s+/g, ' ').slice(0, LONGEST);
    const lower = text
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase();
    // Words that stand after an opener ("does he know …") are what is being asked after.
    const opener = OPENERS.exec(text.toLowerCase());
    const opened = opener ? opener.index + opener[0].length : Infinity;
    let words = wordsOf(text)
      .map((word, at) => ({
        raw: word.raw,
        term: word.term,
        stop: word.stop,
        capital: word.raw[0] !== word.raw[0]?.toLowerCase() && at > 0,
        taken: false,
        start: word.start,
        end: word.end,
        slot: word.start >= opened,
      }))
      .filter((word) => !word.stop);

    // Several words that mean one.
    for (const phrase of phrases) {
      for (let at = 0; at + phrase.key.length <= words.length; at++) {
        if (!phrase.key.every((term, k) => words[at + k]?.term === term)) continue;
        const run = words.slice(at, at + phrase.key.length);
        const [head, tail] = [run[0], run.at(-1)];
        if (!head || !tail) continue;
        words = [...words.slice(0, at), { ...head, raw: text.slice(head.start, tail.end), term: phrase.term, capital: false, end: tail.end }, ...words.slice(at + phrase.key.length)];
      }
    }

    // Names.
    const topics: Topic[] = [];
    const named: string[] = [];
    for (const name of byLength) {
      for (let at = 0; at + name.key.length <= words.length; at++) {
        if (!name.key.every((term, k) => !words[at + k]?.taken && words[at + k]?.term === term)) continue;
        for (let k = 0; k < name.key.length; k++) (words[at + k] as { taken: boolean }).taken = true;
        // (The name of a kind of role is not marked in what is shown: "data" and "engineer" are everywhere.)
        if (![...name.topics].every((id) => id.startsWith('role:'))) named.push(...name.key);
        for (const id of name.topics) {
          const topic = topicById.get(id);
          if (topic && !topics.includes(topic)) topics.push(topic);
        }
      }
    }

    // The rest: what kind of question, what scaffolding, and what to look for.
    const found = new Map<Cue, number>();
    const sought: Sought[] = [];
    const heard: { said: string; as: string }[] = [];
    const marking: { raw: string; term: string }[] = [];
    words.forEach((word) => {
      if (word.taken) return;
      const { start, end, slot } = word;
      const marks = cues.get(word.term);
      if (marks) {
        for (const cue of marks) found.set(cue, (found.get(cue) ?? 0) + 1);
        marking.push({ raw: word.raw, term: word.term });
        return;
      }
      if (weak.has(word.term)) return;
      if (memory.knows(word.term)) {
        sought.push({ raw: word.raw, term: word.term, kind: 'known', start, end, marked: false, slot, outside: false });
        return;
      }
      if (outside.has(word.term)) {
        sought.push({ raw: word.raw, term: word.term, kind: 'lost', start, end, marked: true, slot, outside: true });
        return;
      }
      if (kin.get(word.term)?.length) {
        sought.push({ raw: word.raw, term: word.term, kind: 'kin', start, end, marked: false, slot, outside: false });
        return;
      }
      // A spelling is mended only into a name, a skill, or a word that marks a kind of question: the words people
      // misspell and mean. Mending into any word at all once turned "spend" into "send".
      const mended = memory.repair(word.raw, (term) => skills.has(term) || proper.has(term) || cues.has(term));
      if (mended) {
        heard.push({ said: word.raw, as: mended.written });
        // (A misspelt cue or scaffolding word is still only that.)
        const meant = cues.get(mended.term);
        if (meant) for (const cue of meant) found.set(cue, (found.get(cue) ?? 0) + 1);
        else if (!weak.has(mended.term)) sought.push({ raw: mended.written, term: mended.term, kind: 'known', start, end, marked: false, slot, outside: false });
        return;
      }
      sought.push({ raw: word.raw, term: word.term, kind: 'lost', start, end, marked: word.capital, slot, outside: false });
    });

    const length = wordsOf(text).length;
    return { asked: text, lower, topics, cues: found, sought, long: length > 14, posting: length > POSTING, marking, heard, named };
  }

  /**
   * What was asked after and is not there, as the visitor wrote it. Neighbours are joined ("tight deadlines"), and a
   * plain word of the record standing next to a missing one is part of what is missing: the record has "computing"
   * and no "quantum computing". A skill it names is never swallowed so: "Python and Rust" lacks only Rust.
   */
  function missing(reading: Reading): { phrases: string[]; swallowed: Set<Sought>; telling: Set<Sought> } {
    const lost = reading.sought.filter((word) => word.kind === 'lost');
    // A word the record lacks was asked after if it is a name, or stands where the thing asked after stands. Anywhere
    // else it is only English the record has no use for, unless the question has nothing else in it to answer.
    const otherwise = reading.topics.length > 0 || reading.cues.size > 0 || reading.sought.some((word) => word.kind !== 'lost');
    // (In a posting pasted whole, capitals and position mean little: only the things known to be asked after are told.)
    const telling = new Set(lost.filter((word) => (reading.long ? word.outside : word.marked || word.slot || !otherwise)));
    const swallowed = new Set<Sought>();
    const plain = (word: Sought | undefined) => word !== undefined && word.kind === 'known' && !skills.has(word.term);
    const phrases: string[] = [];
    const inOrder = [...reading.sought].sort((a, b) => a.start - b.start);
    for (let at = 0; at < inOrder.length; at++) {
      if (!telling.has(inOrder[at] as Sought)) continue;
      let from = at;
      let to = at;
      // (Neighbours have nothing between them but a space: not a comma, and not a small word.)
      const joins = (a: Sought | undefined, b: Sought | undefined) => a !== undefined && b !== undefined && /^\s*$/.test(reading.asked.slice(a.end, b.start));
      while (joins(inOrder[from - 1], inOrder[from]) && (telling.has(inOrder[from - 1] as Sought) || plain(inOrder[from - 1]))) from--;
      while (joins(inOrder[to], inOrder[to + 1]) && (telling.has(inOrder[to + 1] as Sought) || plain(inOrder[to + 1]))) to++;
      const run = inOrder.slice(from, to + 1);
      for (const word of run) if (word.kind === 'known') swallowed.add(word);
      phrases.push(run.map((word) => word.raw).join(' '));
      at = to;
    }
    // (A question names a thing or two; a posting pasted whole may ask for a dozen, and all that are missing are worth telling.)
    return { phrases: unique(phrases).slice(0, reading.long ? 10 : 4), swallowed, telling };
  }

  function answer(asked: string): Answer {
    const reading = read(asked);
    const { lower, topics, sought } = reading;
    const lines: Line[] = [];
    const sources: Source[] = [];
    const { phrases: lost, swallowed, telling } = missing(reading);
    const known = sought.filter((word) => word.kind === 'known' && !swallowed.has(word));
    const viaKin = sought.filter((word) => word.kind === 'kin');
    const direct = new Set(known.map((word) => word.term));
    const wanted: Wanted[] = [
      ...known.map((word) => ({ term: word.term, weight: 1 })),
      ...viaKin.flatMap((word) => (kin.get(word.term) ?? []).map((term) => ({ term, weight: 0.6 }))),
      ...known.flatMap((word) => (also.get(word.term) ?? []).filter((term) => !direct.has(term)).map((term) => ({ term, weight: 0.4 }))),
    ];
    const marks = unique([...wanted.map((want) => want.term), ...reading.named]);
    // What he did counts for more than a list he appears in, and a summary of his deeds for less than the deeds. A
    // question of a kind leans to that kind's part of the record, and the map's own pages wait to be asked for.
    const leans = new Set([...reading.cues.keys()].flatMap((cue) => LEANS[cue] ?? []));
    if (ON_THE_MAP.test(lower)) leans.add('site');
    const weigh = (passage: Passage) =>
      (passage.shelf === 'site' ? (leans.has('site') ? 1.4 : 0.55) : leans.has(passage.shelf) ? 1.5 : 1) * (isDeed(passage) ? 1.2 : passage.shelf === 'roles' ? 0.6 : 1);

    const cite = (passage: Passage, score: number | null = null) => {
      const at = sources.findIndex((source) => source.passage.id === passage.id);
      if (at >= 0) return at;
      sources.push({ passage, marks, score });
      return sources.length - 1;
    };
    const say = (text: string) => void lines.push({ text });
    const quote = (passage: Passage | undefined, lead = true, score: number | null = null) => {
      if (passage) lines.push({ ...(lead ? { lead: passage.lead } : {}), text: passage.text, from: cite(passage, score), quoted: true });
    };
    const done = (manner: Manner, how: string, silentOn: string[] = []): Answer => ({
      asked: reading.asked,
      manner,
      read: how,
      lines,
      sources,
      silentOn,
      heard: reading.heard,
      places: unique(sources.map((source) => source.passage.place).filter((place): place is PlaceId => place !== undefined && place !== 'weirwood')).slice(0, 2),
      working: {
        names: topics.map((topic) => ({ name: topic.name, kind: topic.kind })),
        marking: unique(reading.marking.map((word) => word.raw.toLowerCase())),
        words: sought.map((word): Looked => {
          if (word.kind === 'kin') return { word: word.raw, fate: 'kin', as: and((kin.get(word.term) ?? []).map(nameOf)) };
          if (word.kind === 'lost') return { word: word.raw, fate: telling.has(word) ? 'missing' : 'passed' };
          if (swallowed.has(word)) return { word: word.raw, fate: 'missing' };
          const mended = reading.heard.find((mend) => mend.as === word.raw);
          const rarity = Math.min(1, memory.rarity(word.term) / once);
          return mended ? { word: mended.said, fate: 'mended', as: mended.as, rarity } : { word: word.raw, fate: 'found', rarity };
        }),
        passages: memory.size,
      },
    });
    /** The best of some hits, at most so many; a second passage from one post gives way a little to a first from another. */
    const pick = (hits: readonly Hit[], most: number, floor = 0.4): Hit[] => {
      const pool = hits.filter((hit) => hit.score >= (hits[0]?.score ?? 0) * floor);
      const chosen: Hit[] = [];
      const seen = new Map<string, number>();
      while (chosen.length < most && pool.length > 0) {
        let best = 0;
        let bestScore = -1;
        pool.forEach((hit, at) => {
          const score = hit.score * 0.7 ** (seen.get(hit.passage.of ?? hit.passage.id) ?? 0);
          if (score > bestScore) {
            best = at;
            bestScore = score;
          }
        });
        const hit = pool.splice(best, 1)[0] as Hit;
        chosen.push(hit);
        const key = hit.passage.of ?? hit.passage.id;
        seen.set(key, (seen.get(key) ?? 0) + 1);
      }
      return chosen;
    };
    /** The record's own spelling of the words looked for that are worth naming back: skills, and words rare enough to be the point. */
    const nameable = unique(known.filter((word) => skills.has(word.term) || memory.rarity(word.term) >= 2.5).map((word) => nameOf(word.term))).slice(0, 3);
    const toTheMan = (first: string) => {
      say(first);
      say('“The past is already written. The ink is dry.” I can read only what is there. For the rest, ask the man himself.');
      quote(contact, false);
    };
    const silence = (how: string, on: string[]) => {
      toTheMan(on.length ? `The record says nothing of ${and(on.map(said))}.` : 'The record holds nothing that answers that.');
      return done('silent', how, on);
    };

    // Nothing asked.
    if (wordsOf(reading.asked).length === 0) {
      say('Ask, and I will look. His work, his skills, his schooling, a place on this map: whatever is written.');
      return done('greeting', 'nothing asked');
    }

    // A posting pasted whole. It is no question, though it is full of the words questions use ("pay", "contact",
    // "thank you for applying"), so none of the readings below is tried on it. What can be done with it honestly
    // is to say which of the tools it names the record names, which it does not, and lay out the record for the
    // kind of role it is for.
    if (reading.posting) {
      const named = topics.find((topic) => topic.kind === 'role');
      // (Where it names no kind of role that the record puts him forward for, the nearest is taken.)
      const nearest = named ? undefined : memory.search(wanted, { among: (passage) => passage.shelf === 'roles' })[0]?.passage;
      const role = seats.find((entry) => `role:${entry.id}` === (named?.id ?? nearest?.id));
      const pitch = role ? byId.get(`role:${role.id}`) : undefined;
      // The skills the record lists, each as the record writes it, that the posting names: by every word of the
      // skill, or by a word of it that is a name ("ControlLogix" is enough for "ControlLogix/CompactLogix PLCs").
      const terms = new Set(known.map((word) => word.term));
      const has = unique(listed.filter((skill) => skill.terms.every((term) => terms.has(term)) || skill.terms.some((term) => proper.has(term) && terms.has(term))).map((skill) => skill.name));
      say(`This reads as a posting${role ? ` for ${a(role.title)}` : ''}, not a question. I have set what it names against the record.`);
      if (has.length) say(`Of the tools and skills it names, the record names ${count(has.length)}: ${and(has.slice(0, 24))}.`);
      if (lost.length) say(`It says nothing of ${and(lost.map(said))}.`);
      say('I match names. Years, degrees, licences and the like I do not weigh, and whether he fits is yours to judge.');
      if (pitch) quote(pitch, true);
      const proof = pick(memory.search(wanted, { among: (passage) => isDeed(passage) && (!role || (passage.roles?.includes(role.id) ?? false)) }), 4, 0.1);
      for (const hit of proof) quote(hit.passage, true, hit.score);
      const told = done(lost.length ? 'partly' : 'told', `a posting${role ? ` for ${a(role.title)}` : ''}, pasted whole`, lost);
      // (A posting's "role", "build" and "looking" mark no kind of question, and the names it brushes against are not what it is about.)
      return { ...told, working: { ...told.working, marking: [], names: role ? [{ name: role.title, kind: 'role' }] : [] } };
    }

    if (THANKS.test(lower)) {
      say('“It is known.” Ask again when you will.');
      return done('greeting', 'thanks, or a farewell');
    }

    // Asked of the raven himself.
    if (GREETING.test(lower) || OF_HIMSELF.test(lower)) {
      say(
        'I am the Three-Eyed Raven of this map, and no oracle: a search of Hirak’s record, written for this site, with no language model behind it. ' +
          'I answer in the record’s own words and show where each stands; where it is silent, I say so.',
      );
      say('Ask what he does now, whether the record names a skill, what he did at a post, where he studied, or how to reach him.');
      return done('greeting', 'a word for the raven himself');
    }

    // What no résumé holds.
    const unwritten = UNWRITTEN.find((entry) => entry.when.test(lower));
    if (unwritten) {
      toTheMan(`The record does not say ${unwritten.about}.`);
      return done('silent', 'something a résumé does not hold', [unwritten.about]);
    }

    if (HOW_TO_REACH.test(lower)) {
      quote(contact, false);
      return done('told', 'how to reach him');
    }

    // A kind of role.
    const seat = topics.find((topic) => topic.kind === 'role');
    if (seat) {
      const role = seats.find((entry) => `role:${entry.id}` === seat.id);
      const pitch = byId.get(seat.passages[0] as string);
      if (role && pitch) {
        if (lost.length) say(`Of ${and(lost.map(said))} the record says nothing.`);
        say(`Whether he fits is yours to judge. For ${a(role.title)}, the record offers this.`);
        quote(pitch, false);
        const proof = pick(
          memory.search([...keyOf(pitch.text).map((term) => ({ term, weight: 1 })), ...wanted], { among: (passage) => isDeed(passage) && (passage.roles?.includes(role.id) ?? false) }),
          3,
          0.1,
        );
        if (proof.length) say('And behind it:');
        for (const hit of proof) quote(hit.passage, true, hit.score);
        say(`The same record would serve ${a(and(role.alsoKnownAs).replace(/ and ([^,]+)$/, ' or $1'))}.`);
        return done(lost.length ? 'partly' : 'told', `a kind of role: ${role.title}`, lost);
      }
    }

    // Something the record names: a post, a project, a school.
    const things = topics.filter((topic) => topic.kind === 'post' || topic.kind === 'work' || topic.kind === 'school');
    if (things.length) {
      // (Purdue is both a school and an employer. A question about schooling means the first.)
      const schools = things.filter((topic) => topic.kind === 'school');
      const chosen = reading.cues.has('education') && schools.length ? schools : [...schools, ...things.filter((topic) => topic.kind !== 'school')];
      const fields = topics.filter((topic) => topic.kind === 'link');
      // A field of skills named beside it ("machine learning at CloudFinity") is looked for by its skills.
      const sought2: Wanted[] = [...wanted, ...fields.flatMap((field) => keyOf(byId.get(field.passages[0] as string)?.text ?? '').map((term) => ({ term, weight: 0.5 })))];
      const asking = unique([...nameable, ...fields.map((field) => field.name)]);
      const how = `${chosen.map((topic) => topic.name).join(' and ')}${asking.length ? `, looking there for ${and(asking)}` : ''}`;
      if (lost.length) say(`Of ${and(lost.map(said))} the record says nothing.`);

      if (sought2.length === 0) {
        if (chosen.length > 1 && chosen.some((topic) => topic.kind === 'school') && chosen.some((topic) => topic.kind === 'post')) {
          say(`${chosen[0]?.name.split(' ')[0]} stands twice in the record: as his school, and as an employer.`);
        }
        for (const topic of chosen) for (const id of topic.passages) quote(byId.get(id), id === topic.passages[0] && chosen.length > 1);
        return done(lost.length ? 'partly' : 'told', how, lost);
      }

      const within = memory.search(sought2, { among: (passage) => chosen.some((topic) => topic.id === passage.of) });
      if (within.length) {
        say(`${chosen.length === 1 ? (byId.get(chosen[0]?.passages[0] as string)?.lead ?? 'There') : 'There'}, the record ${asking.length ? `names ${and(asking)}` : 'holds this'}:`);
        for (const hit of pick(within, 3, 0.25)) quote(hit.passage, chosen.length > 1, hit.score);
        return done(lost.length ? 'partly' : 'told', how, lost);
      }
      say(`The record of ${and(chosen.map(spoken))} does not name ${asking.length ? and(asking) : 'that'}.`);
      const elsewhere = pick(
        memory.search(sought2, { weigh }).filter((hit) => direct.size === 0 || hit.matched.some((term) => direct.has(term))),
        2,
      );
      if (elsewhere.length) {
        say('It does elsewhere:');
        for (const hit of elsewhere) quote(hit.passage, true, hit.score);
      } else {
        for (const topic of chosen) quote(byId.get(topic.passages[0] as string), false);
      }
      return done('partly', how, [...lost, ...asking]);
    }

    // A place on the map.
    const place = topics.find((topic) => topic.kind === 'place');
    if (place && !topics.some((topic) => topic.kind === 'link') && sought.length === 0) {
      quote(byId.get(place.passages[0] as string), false);
      const told = archive.topics.filter((topic) => topic.place === place.place && (topic.kind === 'post' || topic.kind === 'work'));
      if (told.length) say(`Its page tells of ${and(told.map(spoken))}.`);
      return done('told', `a place on this map: ${place.name}`);
    }

    // A field of skills. ("Tools" beside something to look for is only a word: "security tools" asks after security.)
    const fields = topics.filter((topic) => topic.kind === 'link' && !(direct.size > 0 && LOOSE_FIELDS.includes(topic.id)));
    if (fields.length) {
      if (lost.length) say(`Of ${and(lost.map(said))} the record says nothing.`);
      for (const field of fields.slice(0, 2)) quote(byId.get(field.passages[0] as string));
      const proof = pick(
        memory.search([...wanted, ...fields.flatMap((field) => keyOf(byId.get(field.passages[0] as string)?.text ?? '').map((term) => ({ term, weight: 0.5 })))], { among: isDeed }).filter(
          (hit) => direct.size === 0 || hit.matched.some((term) => direct.has(term)),
        ),
        direct.size ? 3 : 2,
        0.45,
      );
      if (proof.length) say(direct.size && nameable.length ? `Of ${and(nameable)}, it holds this:` : 'And the record shows them at work:');
      for (const hit of proof) quote(hit.passage, true, hit.score);
      return done(lost.length ? 'partly' : 'told', `a field of skills: ${and(fields.map((field) => field.name))}`, lost);
    }

    // Words to look for, and nothing named. (A question with words the record lacks, none of them asked after, and
    // nothing else to look for is still a question of some kind, and falls through to be answered as one.)
    if (wanted.length > 0 || lost.length > 0) {
      const hits = memory.search(wanted, { weigh }).filter((hit) => direct.size === 0 || hit.matched.some((term) => direct.has(term)));
      const how = `a search of the record for ${and(unique([...known, ...viaKin].map((word) => word.raw.toLowerCase()).concat(lost.map((phrase) => phrase.toLowerCase()))).map(said))}`;
      if (hits.length === 0) return silence(how, lost.length ? lost : missingAll(reading));
      // A question mostly made of what the record lacks is not answered by the scraps it has.
      const weight = known.reduce((sum, word) => sum + memory.rarity(word.term), 0);
      if (lost.length && !known.some((word) => skills.has(word.term)) && weight < 0.5 * lost.length * rarest) return silence(how, lost);

      const shown = pick(hits, 3);
      const stoodFor = unique(shown.flatMap((hit) => hit.matched.filter((term) => !direct.has(term))).map(nameOf));
      const yesOrNo = /^(does|do|did|has|have|had|is|was|are|can|could|will|would|any)\b/.test(lower);
      if (known.length === 0) {
        say(`The record does not use the word ${and(viaKin.map((word) => said(word.raw)))}. Of that kind, it names ${and(stoodFor)}:`);
      } else if (lost.length) {
        say(nameable.length ? `The record names ${and(nameable)}, but says nothing of ${and(lost.map(said))}.` : `The record says nothing of ${and(lost.map(said))}. The nearest it holds:`);
      } else if (nameable.length && yesOrNo && !leans.has('site') && hits.every((hit) => hit.passage.shelf === 'site')) {
        // Asked whether he has something that only this site's own places name (its ledger "in the Bitcoin
        // blockchain"), a plain "the record names it" would let a demonstration pass for his experience.
        say(`Of his work and skills, the record does not name ${and(nameable)}. It is named only where the record tells of this site:`);
      } else if (nameable.length) {
        const more = hits.length > shown.length ? `, in ${count(hits.length)} passages. The best of them:` : yesOrNo ? '.' : ':';
        say(yesOrNo ? `The record names ${and(nameable)}${more}` : `Of ${and(nameable)}, the record holds this${hits.length > shown.length ? `, the best of ${count(hits.length)} passages` : ''}:`);
      } else {
        say('The record holds this:');
      }
      if (known.length > 0 && viaKin.length > 0 && stoodFor.length > 0) {
        say(`It does not use the word ${and(viaKin.map((word) => said(word.raw)))}; in its place I have looked for ${and(stoodFor)}.`);
      }
      for (const hit of shown) quote(hit.passage, true, hit.score);
      return done(lost.length ? 'partly' : 'told', how, lost);
    }

    // No words to look for: only the kind of question.
    const cue = (Object.keys(CUES) as Cue[]).reduce<Cue | undefined>((best, each) => ((reading.cues.get(each) ?? 0) > (best ? (reading.cues.get(best) ?? 0) : 0) ? each : best), undefined);
    const kind: Cue = cue ?? (place ? 'site' : AT_PRESENT.test(lower) ? 'current' : IN_THE_PAST.test(lower) ? 'history' : 'who');
    const posts = archive.topics.filter((topic) => topic.kind === 'post');
    const all = (shelf: Passage['shelf'], heads = false) => archive.passages.filter((passage) => passage.shelf === shelf && (!heads || passage.id === passage.of));

    switch (kind) {
      case 'contact':
        quote(contact, false);
        return done('told', 'how to reach him');
      case 'fit':
        say('Whether he fits is yours to judge. The record puts him forward for four seats:');
        for (const passage of all('roles')) lines.push({ lead: passage.heading.replace('Roles · ', ''), text: passage.text, from: cite(passage), quoted: true });
        say('Name one, and I will lay out what stands behind it.');
        return done('told', 'what he is suited to');
      case 'current': {
        const now = posts.filter((topic) => / to the present\.$/.test(byId.get(topic.passages[0] as string)?.text ?? ''));
        say(`He holds ${count(now.length)} post${now.length === 1 ? '' : 's'} today.`);
        for (const topic of now) {
          quote(byId.get(topic.passages[0] as string), false);
          quote(byId.get(topic.passages[1] as string), false);
        }
        return done('told', 'what he does now');
      }
      case 'education':
        for (const passage of all('education')) if (passage.id === passage.of || /cours|class/.test(lower)) quote(passage, false);
        if (!/cours|class/.test(lower) && all('education').some((passage) => passage.id !== passage.of)) say('Ask for his coursework, and I will read it out.');
        return done('told', 'his schooling');
      case 'honours': {
        // "Hackathons" marks the kind of question, and is also a word to look for among them.
        const narrowed = memory.search(
          reading.marking.flatMap((word) => (memory.knows(word.term) ? [{ term: word.term, weight: 1 }] : (kin.get(word.term) ?? []).map((term) => ({ term, weight: 1 })))),
          { among: (passage) => passage.shelf === 'honours' },
        );
        if (narrowed.length && narrowed.length < all('honours').length) {
          say(`Among his certifications and activities, ${count(narrowed.length)} ${narrowed.length === 1 ? 'answers' : 'answer'} to that:`);
          for (const hit of narrowed) quote(hit.passage, false);
          say(`The list has ${count(all('honours').length)} entries in all. Ask for his certifications and activities to hear it.`);
          return done('told', `his certifications and activities, for ${and(reading.marking.map((word) => said(word.raw.toLowerCase())))}`);
        }
        say('The record lists these certifications and activities:');
        for (const passage of all('honours')) quote(passage, false);
        return done('told', 'his certifications and activities');
      }
      case 'impact': {
        const measured = archive.passages.filter((passage) => isDeed(passage) && /\d+(?:–\d+)?%|\d+K\+/.test(passage.text));
        say(`${Count(measured.length)} lines of the record carry a number. The first ${count(Math.min(4, measured.length))}:`);
        for (const passage of measured.slice(0, 4)) quote(passage);
        return done('told', 'what his work changed, in numbers');
      }
      case 'projects':
        say(`The record names ${count(all('projects', true).length)} projects. Ask of any by name.`);
        for (const passage of all('projects', true)) quote(passage, false);
        return done('told', 'his projects');
      case 'skills':
        say(`The record sorts his skills into ${count(all('skills').length)} fields:`);
        for (const passage of all('skills')) quote(passage, false);
        return done('told', 'his skills');
      case 'history':
        say(`${Count(posts.length)} posts, the newest first. Ask of any by name.`);
        for (const topic of posts) quote(byId.get(topic.passages[0] as string), false);
        return done('told', 'where he has worked');
      case 'site':
        quote(byId.get(place?.passages[0] ?? 'place:street-of-steel'), false);
        if (!place) say('Every place on this map holds part of his record, and most run a working system. Name one, and I will say what is there.');
        return done('told', 'this site');
      default:
        quote(byId.get('about:summary'), false);
        quote(byId.get('about:plain'), true);
        say('Ask what he does now, of any post or skill by name, or how to reach him.');
        return done('told', 'who he is');
    }
  }

  /** Every word looked for and not found, when nothing else was. */
  function missingAll(reading: Reading): string[] {
    return unique(reading.sought.filter((word) => word.kind !== 'known').map((word) => word.raw)).slice(0, 4);
  }

  return { answer, memory, passages: archive.passages };
}
