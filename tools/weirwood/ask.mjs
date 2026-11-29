// Put a question to the raven from the terminal, and see how he read it.
//
//   node tools/weirwood/ask.mjs "Has he worked with Kafka?" "Does he know Rust?"
//   node tools/weirwood/ask.mjs --trial          every question of his trial, and how he fared
//   node tools/weirwood/ask.mjs --trial --wrong  only the ones he got wrong
//
// The raven is the site's own module, loaded here as Vite loads it for the site.

import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const vite = await createServer({ root, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });

function show(answer) {
  console.log(`\n? ${answer.asked}`);
  console.log(`  [${answer.manner}] read as ${answer.read}`);
  for (const mend of answer.heard) console.log(`  (read “${mend.said}” as “${mend.as}”)`);
  for (const line of answer.lines) {
    const text = line.quoted ? `“${line.text}”` : line.text;
    console.log(`  ${line.lead ? `${line.lead}: ` : ''}${text}${line.from === undefined ? '' : ` [${line.from + 1}]`}`);
  }
  answer.sources.forEach((source, at) => console.log(`    ${at + 1}. ${source.passage.id}${source.score === null ? '' : ` (${source.score.toFixed(2)})`}`));
  if (answer.silentOn.length) console.log(`  silent on: ${answer.silentOn.join('; ')}`);
  if (answer.places.length) console.log(`  go to: ${answer.places.join(', ')}`);
}

try {
  const { theRaven } = await vite.ssrLoadModule('/src/systems/weirwood/theRaven.ts');
  const raven = theRaven();
  if (args.includes('--trial')) {
    const { examine } = await vite.ssrLoadModule('/src/systems/weirwood/examine.ts');
    const { QUESTIONS } = await vite.ssrLoadModule('/src/systems/weirwood/questions.ts');
    const report = examine(raven, QUESTIONS);
    for (const row of report.rows) {
      if (args.includes('--wrong') && row.right) continue;
      console.log(`${row.right ? '✓' : '✗'} [${row.question.set}] ${row.question.ask}${row.right ? '' : `\n    ${row.why}`}`);
      if (!row.right && args.includes('--show')) show(row.answer);
    }
    for (const [set, tally] of Object.entries(report.sets)) console.log(`${set}: ${tally.right} of ${tally.asked}`);
  } else {
    for (const question of args.filter((arg) => !arg.startsWith('--'))) show(raven.answer(question));
  }
} finally {
  await vite.close();
}
