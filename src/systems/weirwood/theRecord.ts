// The record as the site keeps it: Hirak's content cut into passages, told
// which working systems run where. The raven answers from it, and the Iron
// Bank's ledger seals it; both must mean the same record, so both take it
// from here.

import { systems } from '../registry';
import type { PlaceId } from '../../content';
import { writeRecord, type Archive, type Running } from './record';

let kept: Archive | undefined;

export function theRecord(): Archive {
  if (!kept) {
    const running: Running = {};
    for (const [place, system] of Object.entries(systems)) running[place as PlaceId] = { name: system.name, plain: system.plain };
    kept = writeRecord(running);
  }
  return kept;
}
