// The raven as the site keeps him, reading the record as it stands.

import { createRaven, type Raven } from './raven';
import { theRecord } from './theRecord';

let kept: Raven | undefined;

export function theRaven(): Raven {
  kept ??= createRaven(theRecord());
  return kept;
}
