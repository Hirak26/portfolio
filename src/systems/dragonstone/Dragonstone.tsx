// Dragonstone's two working systems, side by side under one roof: the trial
// (an evaluation harness for code) and the flames (a text classifier and the
// measures of how far to trust it). Both are about the same thing, which is
// Hirak's work in AI: not taking a model's answer on its looks.

import { useState } from 'react';
import { debug } from '../../system/debug';
import type { SystemProps } from '../registry';
import { Flames } from './flames/Flames';
import { Trial } from './trial/Trial';
import './dragonstone.css';

const HALLS = [
  { id: 'trial', name: 'Trial by combat', plain: 'two answers to a coding task: name the better, then run the tests' },
  { id: 'flames', name: 'The flames', plain: 'a text classifier that shows its working, and how often it is wrong' },
] as const;

/** For stills: `?trouble=` viper, bronn or hound opens a trial already fought; flames, leak or lore opens the flames. */
const IN_FLAMES = ['flames', 'leak', 'lore'];

export default function Dragonstone(_: SystemProps) {
  const [hall, setHall] = useState<(typeof HALLS)[number]['id']>(debug.trouble && IN_FLAMES.includes(debug.trouble) ? 'flames' : 'trial');

  return (
    <div className="ds">
      <div className="ds-halls" role="tablist" aria-label="Dragonstone’s two systems">
        {HALLS.map((entry) => (
          <button type="button" role="tab" key={entry.id} id={`ds-tab-${entry.id}`} aria-selected={entry.id === hall} aria-controls="ds-hall" onClick={() => setHall(entry.id)}>
            <b>{entry.name}</b>
            <i>{entry.plain}</i>
          </button>
        ))}
      </div>
      <div className="ds-hall" id="ds-hall" role="tabpanel" aria-labelledby={`ds-tab-${hall}`}>
        {hall === 'trial' ? <Trial preset={debug.trouble} /> : <Flames preset={debug.trouble} />}
      </div>
    </div>
  );
}
