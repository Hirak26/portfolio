// The raven as the site keeps him: reading the record as it stands, and told
// which working systems run where.

import { systems } from '../registry';
import type { PlaceId } from '../../content';
import { createRaven, type Raven } from './raven';
import { writeRecord, type Running } from './record';

let kept: Raven | undefined;

export function theRaven(): Raven {
  if (!kept) {
    const running: Running = {};
    for (const [place, system] of Object.entries(systems)) running[place as PlaceId] = { name: system.name, plain: system.plain };
    kept = createRaven(writeRecord(running));
  }
  return kept;
}
