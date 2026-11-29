// The ledger as the site keeps it. The file is written only by
// tools/braavos/seal.mjs; here it is read, and believed no further than
// `audit` can check it.

import type { Ledger } from './ledger';
import written from './ledger.json';

export const theLedger = written as unknown as Ledger;
