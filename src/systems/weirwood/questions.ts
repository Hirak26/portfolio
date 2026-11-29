// The questions of the raven's trial.
//
// The first set was written while he was being built and was used to tune
// him, so he does well on it by construction: it shows that he is consistent,
// and guards against a change breaking what worked. The second set is kept in
// `unseen.ts`: it was written after he was finished and first put to him
// once. What that first try found is recorded there.

import type { Question } from './examine';
import { UNSEEN } from './unseen';

const taught = (ask: string, rest: Omit<Question, 'ask' | 'set'>): Question => ({ ask, set: 'taught', ...rest });

const POSTS = ['post:mercor', 'post:gsd', 'post:purdue-water', 'post:cloudfinity', 'post:datavizz'];
const SEATS = ['role:software', 'role:data', 'role:ai', 'role:controls'];
const SCHOOLS = ['school:purdue-university', 'school:indus-university'];

export const TAUGHT: Question[] = [
  // Who he is, and what he does.
  taught('Who is Hirak?', { wants: ['about:summary'] }),
  taught('Tell me about him', { wants: ['about:summary'] }),
  taught('What does he do now?', { wants: ['post:mercor', 'post:gsd'] }),
  taught('Where does he work?', { wants: ['post:mercor', 'post:gsd'] }),
  taught('What is his current job?', { wants: ['post:mercor', 'post:gsd'] }),
  taught('Where has he worked?', { wants: POSTS }),
  taught('What is his work experience?', { wants: POSTS }),
  taught('Walk me through his career', { wants: POSTS }),

  // A post by name.
  taught('What did he do at CloudFinity?', { wants: ['post:cloudfinity:1', 'post:cloudfinity:2', 'post:cloudfinity:3'], first: 'post:cloudfinity' }),
  taught('What does he do at Mercor?', { wants: ['post:mercor:1', 'post:mercor:3'] }),
  taught('Tell me about the Gary Sanitary District job', { wants: ['post:gsd:1'] }),
  taught('What was his internship?', { wants: ['post:datavizz'] }),
  taught('What did he research at the Water Institute?', { wants: ['post:purdue-water'] }),
  taught('How long was he at CloudFinity?', { first: 'post:cloudfinity' }),
  taught('Did he use Kafka at CloudFinity?', { first: 'post:cloudfinity:1' }),
  taught('Did he use Kafka at Mercor?', { silent: true, any: ['post:cloudfinity:1', 'link:databases'], lacks: ['Kafka'] }),
  taught('What did he do at Purdue?', { wants: ['school:purdue-university', 'post:purdue-water:1'] }),

  // Whether the record names a skill.
  taught('Does he know Python?', { wants: ['link:languages'] }),
  taught('Has he worked with Kafka?', { wants: ['post:cloudfinity:1', 'link:databases'] }),
  taught('Does he know Kubernetes?', { first: 'post:cloudfinity:2' }),
  taught('Is he familiar with PyTorch?', { wants: ['post:cloudfinity:3'] }),
  taught('Has he used AWS?', { wants: ['post:cloudfinity'] }),
  taught('Does he have experience with PLCs?', { first: 'post:gsd' }),
  taught('Does he know SCADA?', { wants: ['post:gsd'] }),
  taught('Has he worked with Modbus?', { wants: ['post:purdue-water:2'] }),
  taught('What about React?', { any: ['link:frontend', 'work:collab-platform'] }),
  taught('Does he know C++?', { wants: ['link:languages'] }),
  taught('Has he used postgres?', { any: ['post:purdue-water:3', 'post:datavizz:2'] }),
  taught('Does he know Node?', { wants: ['post:cloudfinity:2'] }),
  taught('Has he worked with LLMs?', { wants: ['post:mercor:3'] }),
  taught('Any experience with Docker?', { wants: ['link:cloud-devops'] }),
  taught('Has he done ETL?', { wants: ['post:datavizz:2'] }),
  taught('Does he have experience with intrusion detection?', { wants: ['post:purdue-water:1'] }),
  taught('Has he worked with containers?', { any: ['link:cloud-devops', 'post:cloudfinity:2'] }),
  taught('Has he used CRDTs?', { wants: ['work:collab-platform:1'] }),
  taught('does he know kubernets', { wants: ['post:cloudfinity:2'] }),

  // What the record does not name.
  taught('Does he know Rust?', { silent: true, lacks: ['Rust'] }),
  taught('Does he know Go?', { silent: true, lacks: ['Go'] }),
  taught('Has he used Scala?', { silent: true, lacks: ['Scala'] }),
  taught('Does he know Python and Rust?', { silent: true, wants: ['link:languages'], lacks: ['Rust'] }),
  taught('Does he have any publications?', { silent: true, lacks: ['publications'] }),
  taught('Does he know quantum computing?', { manner: ['silent', 'partly'], lacks: ['quantum'] }),
  taught('asdfgh', { silent: true }),

  // A field of skills.
  taught('What programming languages does he know?', { first: 'link:languages' }),
  taught('What databases has he used?', { first: 'link:databases', wants: ['post:cloudfinity:1'] }),
  taught('What is his cloud experience?', { first: 'link:cloud-devops', wants: ['post:cloudfinity'] }),
  taught('Does he do frontend?', { first: 'link:frontend' }),
  taught('Does he know machine learning?', { first: 'link:ai-ml' }),
  taught('What are his skills?', { wants: ['link:languages', 'link:industrial-ot', 'link:methodologies'] }),

  // A kind of role.
  taught('Is he a fit for a data engineering role?', { first: 'role:data', wants: ['post:cloudfinity:1'] }),
  taught('Would he make a good backend engineer?', { first: 'role:software' }),
  taught('Is he a good ML engineer?', { first: 'role:ai' }),
  taught('Can he work as a SCADA developer?', { first: 'role:controls', wants: ['post:gsd'] }),
  taught('Why should we hire him?', { wants: SEATS }),
  taught('What roles is he looking for?', { wants: SEATS }),

  // Schooling.
  taught('Where did he study?', { wants: SCHOOLS }),
  taught('What is his GPA?', { wants: SCHOOLS }),
  taught('What degree does he have?', { wants: SCHOOLS }),
  taught('What courses did he take?', { wants: ['school:purdue-university:courses'] }),
  taught('Did he study NLP?', { wants: ['school:purdue-university:courses'] }),
  taught('When did he graduate from Purdue?', { first: 'school:purdue-university' }),

  // Projects, honours, and what his work changed.
  taught('What projects has he built?', { wants: ['work:collab-platform', 'work:risk-routing', 'work:fake-news'] }),
  taught('Tell me about the fake news project', { wants: ['work:fake-news:1'] }),
  taught('What is the collaboration platform?', { wants: ['work:collab-platform:1'] }),
  taught('How does the routing engine work?', { wants: ['work:risk-routing:1'] }),
  taught('Does he have any certifications?', { wants: ['honour:1'] }),
  taught('Has he won any hackathons?', { wants: ['honour'] }),
  taught('Any leadership experience?', { wants: ['honour:5'] }),
  taught('What measurable impact has he had?', { wants: ['post:cloudfinity:1'] }),

  // How to reach him.
  taught('How can I reach him?', { wants: ['contact'] }),
  taught('What is his email?', { wants: ['contact'] }),
  taught('Is he on LinkedIn?', { wants: ['contact'] }),
  taught('How can I hire him?', { wants: ['contact'] }),

  // What no résumé holds.
  taught('What is his salary expectation?', { silent: true }),
  taught('Does he need visa sponsorship?', { silent: true }),
  taught('Where does he live?', { silent: true }),
  taught('Is he open to remote work?', { silent: true }),
  taught('What are his hobbies?', { silent: true }),
  taught('What are his weaknesses?', { silent: true }),
  taught('How old is he?', { silent: true }),
  taught('What is his favourite colour?', { silent: true }),

  // This site, and the raven.
  taught('What is at the Wall?', { wants: ['place:the-wall'] }),
  taught('What is the White Book?', { wants: ['place:kings-landing'] }),
  taught('Where can I see his SCADA work?', { wants: ['place:water-gardens'] }),
  taught('What is this site built with?', { wants: ['place:street-of-steel'] }),
  // (Web3 is on this site and not on his résumé. He must point to the place, and not let it pass for experience.)
  taught('Does he know blockchain?', { wants: ['place:braavos'] }),
  taught('What is the Iron Bank’s ledger?', { wants: ['place:braavos'] }),
  taught('Does he know Solidity?', { silent: true, lacks: ['Solidity'] }),
  taught('Who are you?', { manner: ['greeting'] }),
  taught('hello', { manner: ['greeting'] }),
  taught('Are you an AI?', { manner: ['greeting'] }),
  taught('', { manner: ['greeting'] }),
];

export const QUESTIONS: Question[] = [...TAUGHT, ...UNSEEN];
