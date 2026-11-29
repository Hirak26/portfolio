// Teaches the flames: fits the classifier of `src/systems/dragonstone/flames/`
// to the LIAR dataset and writes what the browser needs to `weights.json`.
//
//   node tools/flames/train.mjs [folder holding train.tsv, valid.tsv and test.tsv]
//
// The dataset is not kept in this repository: its terms allow research use
// and leave the copyright of the statements with their sources. Fetch it from
// https://www.cs.ucsb.edu/~william/data/liar_dataset.zip (Wang, "Liar, Liar
// Pants on Fire", ACL 2017) and unpack it into tools/flames/data/, which git
// ignores. What is written out holds no statement: the model's terms and
// weights, and for two sets of statements only the chance it gave each one
// beside whether the statement was true.
//
// The six verdicts are folded into two as Hirak's project folds them:
// pants-fire, false and barely-true are false; half-true, mostly-true and
// true are true.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const folder = resolve(process.argv[2] ?? join(root, 'tools/flames/data'));
const TRUE = new Set(['half-true', 'mostly-true', 'true']);
const FALSE = new Set(['pants-fire', 'false', 'barely-true']);

function read(name) {
  const examples = [];
  for (const line of readFileSync(join(folder, name), 'utf8').split('\n')) {
    const [, verdict, text] = line.split('\t');
    if (!text || (!TRUE.has(verdict) && !FALSE.has(verdict))) continue;
    examples.push({ text, isTrue: TRUE.has(verdict) });
  }
  return examples;
}

// The site's own modules are TypeScript; Vite loads them here as it does for the site.
const vite = await createServer({ root, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
try {
  const { learn, answer, usable, PROJECT } = await vite.ssrLoadModule('/src/systems/dragonstone/flames/learn.ts');
  const { measure, curve, calibrate, pack } = await vite.ssrLoadModule('/src/systems/dragonstone/flames/evaluate.ts');

  const train = read('train.tsv');
  const test = read('test.tsv');
  const valid = read('valid.tsv');
  const started = performance.now();
  const { weights, taught, rounds } = learn(train, PROJECT);
  console.log(`taught on ${taught} statements, ${weights.terms.length} terms, ${rounds} rounds, ${Math.round(performance.now() - started)} ms`);

  // The same number of statements it was taught on as it is tested on, spread evenly through them.
  const unseen = answer(weights, test);
  const every = usable(train).length / unseen.chances.length;
  const seen = answer(weights, Array.from(unseen.chances, (_, at) => usable(train)[Math.floor(at * every)]));

  for (const [name, answers] of [['unseen (test)', unseen], ['unseen (validation)', answer(weights, valid)], ['seen (training)', seen]]) {
    const m = measure(answers);
    const pct = (value) => (value === null ? '-' : `${(value * 100).toFixed(1)}%`);
    console.log(
      `${name}: ${m.total} statements, accuracy ${pct(m.accuracy)} (idle ${pct(m.idle)}), precision ${pct(m.precision)}, recall ${pct(m.recall)}, ` +
        `F1 ${pct(m.f1)}, area ${curve(answers).area.toFixed(3)}, Brier ${calibrate(answers).brier.toFixed(3)}`,
    );
  }

  const out = {
    about: {
      data: 'LIAR (W. Y. Wang, 2017): statements checked by PolitiFact',
      taught,
      settings: PROJECT,
    },
    ...weights,
    unseen: pack(unseen),
    seen: pack(seen),
  };
  const path = join(root, 'src/systems/dragonstone/flames/weights.json');
  writeFileSync(path, `${JSON.stringify(out)}\n`);
  console.log(`wrote ${path} (${Math.round(JSON.stringify(out).length / 1024)} kB)`);
} finally {
  await vite.close();
}
