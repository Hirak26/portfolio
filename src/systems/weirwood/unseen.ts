// The second set of the raven's trial: fifty questions written after he
// passed every question of the first set, in the words a recruiter, an
// engineer or a passer-by might use, and marked for what a careful reader of
// the record would answer. They were put to him once before anything was
// changed, and what that first try found is kept in FIRST_TRY below. The engine
// as it stood then is commit bb21578c: checked out, `node tools/weirwood/ask.mjs
// --trial` prints the same count.
//
// Mistakes found by a held-back set stop being held back the moment they are
// mended. So the number that says how he meets a stranger's question is the
// first one, and today's number on this set is only a guard against breaking
// what was mended.

import type { Question } from './examine';

const unseen = (ask: string, rest: Omit<Question, 'ask' | 'set'>): Question => ({ ask, set: 'unseen', ...rest });

const POSTS = ['post:mercor', 'post:gsd', 'post:purdue-water', 'post:cloudfinity', 'post:datavizz'];

export const UNSEEN: Question[] = [
  unseen('Can you give me a quick summary of this candidate?', { wants: ['about:summary'] }),
  unseen('What’s his most recent position?', { wants: ['post:mercor', 'post:gsd'] }),
  unseen('How many years did he spend at CloudFinity?', { first: 'post:cloudfinity' }),
  unseen('Which companies has he been employed by?', { wants: POSTS }),
  unseen('Does the candidate have hands-on Spark experience?', { wants: ['post:cloudfinity:1'] }),
  unseen('Is he comfortable with TypeScript?', { any: ['link:languages', 'work:collab-platform'] }),
  unseen('Has Hirak deployed anything on Kubernetes?', { wants: ['post:cloudfinity:2'] }),
  unseen('Tell me about his work with PLCs and HMIs', { wants: ['post:gsd:1'] }),
  unseen('What did he build with FastAPI?', { any: ['post:purdue-water:3', 'post:datavizz:1'] }),
  unseen('Any Snowflake experience?', { wants: ['post:cloudfinity:1'] }),
  unseen('Does he know Terraform?', { wants: ['link:cloud-devops'] }),
  unseen('Has he fine-tuned any models?', { any: ['work:fake-news:1', 'link:concepts'] }),
  unseen('What ML frameworks has he used?', { any: ['link:ai-ml', 'post:cloudfinity:3'] }),
  unseen('Is he experienced with OPC UA?', { wants: ['post:purdue-water:2'] }),
  unseen('What kind of anomaly detection has he done?', { wants: ['post:purdue-water:1'] }),
  unseen('Has he written any REST APIs?', { any: ['post:cloudfinity:2', 'post:datavizz:1'] }),
  unseen('Does he know Java?', { wants: ['link:languages'] }),
  unseen('What about Angular or Vue?', { silent: true, wants: ['link:frontend'], lacks: ['Vue'] }),
  unseen('Does he have Airflow or dbt experience?', { silent: true, lacks: ['Airflow'] }),
  unseen('Has he worked with Ignition SCADA?', { silent: true, any: ['post:gsd'], lacks: ['Ignition'] }),
  unseen('Is he a US citizen?', { silent: true }),
  unseen('Would he relocate to Texas?', { silent: true }),
  unseen('What’s his expected compensation?', { silent: true }),
  unseen('Does he speak Spanish?', { silent: true, lacks: ['Spanish'] }),
  unseen('Has he managed a team?', { silent: true }),
  unseen('What was his thesis about?', { silent: true, lacks: ['thesis'] }),
  unseen('Would he be a good fit for a controls engineer opening?', { first: 'role:controls' }),
  unseen('We’re hiring a machine learning engineer. Is he qualified?', { first: 'role:ai' }),
  unseen('Is he suited to full-stack work?', { wants: ['role:software'] }),
  unseen('What is his master’s degree in?', { first: 'school:purdue-university' }),
  unseen('Which university did he attend for undergrad?', { wants: ['school:indus-university'] }),
  unseen('Did he take any courses on operating systems?', { wants: ['school:purdue-university:courses'] }),
  unseen('What side projects does he have?', { wants: ['work:collab-platform', 'work:risk-routing', 'work:fake-news'] }),
  unseen('Tell me more about the real-time collaborative editor', { wants: ['work:collab-platform:1'] }),
  unseen('What tech did he use for the fake news detector?', { wants: ['work:fake-news'] }),
  unseen('Has he been to any conferences?', { wants: ['honour:6'] }),
  unseen('What’s his GitHub?', { wants: ['contact'] }),
  unseen('I’d like to schedule an interview. Who do I email?', { wants: ['contact'] }),
  unseen('Where on this site can I try the intrusion detection demo?', { wants: ['place:the-wall'] }),
  unseen('What is the Kingsroad planner?', { wants: ['place:crossroads'] }),
  unseen('What’s in Braavos?', { wants: ['place:braavos'] }),
  unseen('Is this thing powered by ChatGPT?', { manner: ['greeting'] }),
  unseen('thanks!', { manner: ['greeting'] }),
  // (Marked wrong on the first try and again after mending, for quoting what he did with Python and not the list of
  // languages it stands in. The mark was too narrow, and was widened to take either.)
  unseen('wat is his experiance with pyhton', { any: ['link:languages', 'post:cloudfinity:2', 'post:datavizz:1', 'post:purdue-water'] }),
  unseen('does he know sql and nosql databases', { wants: ['link:databases'] }),
  unseen('What did he do between 2022 and 2024?', { wants: ['post:cloudfinity'] }),
  unseen('What’s the most impressive thing he’s done?', { any: ['post:cloudfinity', 'role:data', 'role:software', 'role:ai', 'role:controls'] }),
  unseen('Does he have a PhD?', { manner: ['silent', 'partly'], lacks: ['PhD'] }),
  unseen('How good is his English?', { silent: true }),
  unseen('What security tools does he know?', { any: ['post:purdue-water:2', 'link:industrial-ot'] }),
];

/**
 * What the first try found, on 29 November 2026, before anything was mended. Filled in once and not changed after.
 *
 * Nine of the thirteen misses were silences he had no need to keep: an ordinary word the record lacks ("quick",
 * "attend", "employed", "impressive") was taken for the thing being asked after. One was a spelling "mended" into
 * the wrong word ("spend" into "send"), one a question about himself that he answered about Hirak, one thanks he
 * answered with a summary, and one ("conferences") needed knowing that WEFTEC is a conference, which no search of
 * the record's words can know. None of the thirteen was a false statement about Hirak.
 */
export const FIRST_TRY = {
  asked: 50,
  right: 37,
  wrong: [
    'Can you give me a quick summary of this candidate?',
    'How many years did he spend at CloudFinity?',
    'Which companies has he been employed by?',
    'What ML frameworks has he used?',
    'Which university did he attend for undergrad?',
    'Has he been to any conferences?',
    'I’d like to schedule an interview. Who do I email?',
    'Is this thing powered by ChatGPT?',
    'thanks!',
    'wat is his experiance with pyhton',
    'What did he do between 2022 and 2024?',
    'What’s the most impressive thing he’s done?',
    'What security tools does he know?',
  ],
};
