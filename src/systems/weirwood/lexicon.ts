// What the raven knows about questions, as opposed to what he knows about
// Hirak. None of this is fact: it is vocabulary. The names a visitor might
// call a post or a project by, the words that mark a question as being about
// schooling or about contact, the words that carry no question at all, and
// the things a résumé does not hold whoever asks.

/** Other names for the things the record names. Each is matched as a run of words; a name may point at more than one thing. */
export const NAMES: { [topic: string]: string[] } = {
  'post:mercor': ['Mercor'],
  'post:gsd': ['Gary Sanitary District', 'Gary Sanitary', 'Sanitary District', 'GSD', 'Gary', 'treatment plant', 'wastewater plant', 'the plant'],
  'post:purdue-water': ['Purdue University Water Institute', 'Purdue Water Institute', 'Water Institute', 'Purdue', 'research assistant', 'graduate research'],
  'post:cloudfinity': ['CloudFinity', 'Cloud Finity'],
  'post:datavizz': ['DataVizz', 'Data Vizz', 'internship', 'intern'],
  'school:purdue-university': ['Purdue University', 'Purdue'],
  'school:indus-university': ['Indus University', 'Indus'],
  'work:collab-platform': [
    'Distributed Real-Time Collaboration Platform',
    'collaboration platform',
    'collaborative editor',
    'collaborative text editor',
    'real-time collaboration',
    'text editor',
    'collaboration project',
  ],
  'work:risk-routing': ['Risk-Aware Graph Routing System', 'graph routing', 'risk-aware routing', 'routing system', 'routing engine', 'routing project', 'routing'],
  'work:fake-news': ['Fake News Detection', 'fake news detector', 'fake news', 'fake-news', 'misinformation'],
  'role:software': [
    'software engineering role',
    'software engineer',
    'software engineering',
    'software developer',
    'backend engineer',
    'backend developer',
    'back-end engineer',
    'full-stack engineer',
    'full stack developer',
    'cloud engineer',
    'web developer',
    'SWE',
    'SDE',
  ],
  'role:data': ['data engineer', 'data engineering', 'data platform engineer', 'analytics engineer', 'ETL developer', 'data role'],
  'role:ai': [
    'AI/ML software engineer',
    'AI/ML engineer',
    'AI engineer',
    'ML engineer',
    'machine learning engineer',
    'LLM engineer',
    'AI evaluation engineer',
    'AI role',
    'ML role',
    'machine learning role',
  ],
  'role:controls': [
    'Controls & SCADA Software Engineer',
    'controls and SCADA',
    'SCADA developer',
    'SCADA engineer',
    'SCADA role',
    'automation engineer',
    'controls engineer',
    'controls role',
    'control systems engineer',
    'industrial software engineer',
    'OT/ICS security engineer',
    'OT security engineer',
    'PLC programmer',
  ],
  'link:languages': ['programming languages', 'coding languages', 'languages', 'language'],
  'link:backend': ['backend', 'back-end', 'back end', 'server side'],
  'link:frontend': ['frontend', 'front-end', 'front end', 'user interface', 'UI'],
  'link:databases': ['databases', 'database', 'data stores'],
  'link:concepts': ['concepts'],
  'link:ai-ml': ['AI/ML systems', 'AI/ML', 'machine learning', 'artificial intelligence', 'ML', 'AI'],
  'link:cloud-devops': ['Cloud/DevOps', 'cloud computing', 'cloud', 'DevOps', 'dev ops'],
  'link:industrial-ot': ['Industrial/OT', 'industrial control', 'industrial automation', 'industrial', 'operational technology', 'OT'],
  'link:tools': ['tools', 'tooling'],
  'link:methodologies': ['methodologies', 'methodology'],
  'place:winterfell': ['Winterfell'],
  'place:kings-landing': ['Kings Landing', 'White Book'],
  'place:riverlands': ['Riverlands', 'raven network'],
  'place:dragonstone': ['Dragonstone', 'trial by combat', 'the flames'],
  'place:the-wall': ['the Wall'],
  'place:water-gardens': ['Water Gardens', 'waterworks'],
  'place:crossroads': ['Crossroads', 'Kingsroad planner', 'Kingsroad'],
  'place:citadel': ['Citadel', 'maester chain'],
  'place:braavos': ['Braavos', 'Iron Bank'],
  'place:street-of-steel': ['Street of Steel'],
  'place:weirwood': ['Weirwood'],
  'place:iron-throne': ['Iron Throne'],
};

/** What kind of question it is, when it names nothing in particular: the words that mark each kind. */
export const CUES = {
  contact: 'contact email mail reach touch raven message interview connect call',
  site: 'site website page map realm demo demos tour',
  fit: 'fit fits suited suitable suit hire hiring strength strengths looking seeking seek target targeting best standout special unique',
  current: 'now current currently today present presently nowadays lately latest recent recently',
  education:
    'study studied studies degree degrees university college school schooling education educated gpa grade grades cgpa coursework course courses class classes ' +
    'master bachelor graduate graduated graduation major academic academics qualification qualifications',
  honours:
    'award awards honour honor honours honors certification certifications certificate certificates certified hackathon hackathons activity activities ' +
    'achievement achievements accomplishment accomplishments extracurricular leadership won prize prizes recognition',
  impact:
    'impact result results number numbers metric metrics measurable quantified quantify percent percentage improvement improvements outcome outcomes ' +
    'impressive proud proudest biggest greatest',
  projects: 'project projects portfolio repo repos repository repositories build built building side personal',
  skills: 'skill skills skilled stack technology technologies tech toolset toolkit proficient expertise competencies',
  history:
    'history career timeline job jobs role roles employer employers company companies employment position positions previous previously past experience experienced experiences held',
  who: 'who introduce introduction summary summarise summarize overview bio biography profile',
} as const;

export type Cue = keyof typeof CUES;

/** Which shelves of the record a kind of question leans towards, when it also names something to look for. */
export const LEANS: Partial<{ [cue in Cue]: string[] }> = {
  education: ['education'],
  honours: ['honours'],
  projects: ['projects'],
  skills: ['skills'],
  history: ['experience'],
  current: ['experience'],
  site: ['site'],
};

/** Words of a question that are neither its subject nor its kind: the scaffolding people ask with. */
export const WEAK =
  'able actually ago already approach area areas aspect aspects back basically bit brief briefly candidate capable chance come comes comfortable concerning day deal dealt ' +
  'describe detail details different done else elaborate etc ever exactly example examples explain familiar familiarity far feel find first get gets give go goes going good got great ' +
  'guess guy hand hands handle handled happen hear help idea important interested interesting involve involved kind know knowledge known knows last let like little long look lot ' +
  'main make makes mean mention mentioned mostly name named need new next nice often ok okay part particular people person please point possible pretty quite really regarding ' +
  'related right say says said see seem show shows simply someone something anything anyone sort sound specific specifically start still stuff sure take talk tell thanks thank ' +
  'thing things think thoughts through time times top try type typical understand use used uses using usually walk want way ways well went whether word words work worked working ' +
  'works written wrote year years yes yet question questions answer answers record resume';

/**
 * Words the raven can stand in for with words the record does use, when the
 * record lacks the word itself. He says that he has done so.
 */
export const KIN: { [word: string]: string } = {
  container: 'Docker Kubernetes',
  containers: 'Docker Kubernetes',
  containerization: 'Docker Kubernetes',
  containerisation: 'Docker Kubernetes',
  orchestration: 'Kubernetes',
  serverless: 'Lambda',
  iac: 'Terraform',
  queue: 'Kafka SQS',
  queues: 'Kafka SQS',
  messaging: 'Kafka SQS',
  broker: 'Kafka',
  warehouse: 'Snowflake Hive',
  warehousing: 'Snowflake Hive',
  lakehouse: 'Snowflake Hive',
  bigdata: 'Spark Hadoop Hive',
  neural: 'LSTM BERT PyTorch',
  chatgpt: 'LLM',
  gpt: 'LLM',
  openai: 'LLM',
  claude: 'LLM',
  gemini: 'LLM',
  copilot: 'LLM agents',
  chatbot: 'LLM',
  chatbots: 'LLM',
  prompting: 'prompts LLM',
  testing: 'TDD',
  tests: 'TDD',
  versioning: 'Git',
  vcs: 'Git',
  wastewater: 'treatment plant',
  sewage: 'treatment plant',
  utility: 'treatment plant',
  utilities: 'treatment plant',
  lead: 'Head',
  leading: 'Head',
  leader: 'Head',
  leadership: 'Head',
  won: 'Winner Finalist',
  win: 'Winner Finalist',
  prize: 'Winner Finalist',
  prizes: 'Winner Finalist',
  award: 'Winner Finalist',
  awards: 'Winner Finalist',
  certification: 'Academy',
  certifications: 'Academy',
  certificate: 'Academy',
  certified: 'Academy',
  conference: 'WEFTEC',
  conferences: 'WEFTEC',
  hacking: 'intrusion',
  firewall: 'segmentation',
  firewalls: 'segmentation',
};

/** Words the record does use that should also be looked for by their near neighbours, at a lower weight. */
export const ALSO: { [word: string]: string } = {
  security: 'cybersecurity intrusion IDS',
  cybersecurity: 'security intrusion IDS',
};

/**
 * Words after which whatever follows is the thing being asked after: "does he know …", "experience with …",
 * "does he have …", "is he a …". A word the record lacks is reported as missing when it follows one of these;
 * elsewhere in a question that can be answered without it, it is only English the record has no use for ("a quick
 * summary").
 */
export const OPENERS =
  /\b(know|knows|knew|knowing|use|used|uses|using|with|in|on|about|of|at|speak|speaks|spoken|learn|learned|learnt|understand|understands|any)\b|\bhe (do|doing|done|have|has|had|an?)\b/;

/** Fields of skills whose names are also everyday words. Named beside something else to look for, they are not the subject. */
export const LOOSE_FIELDS = ['link:tools', 'link:concepts', 'link:methodologies'];

/**
 * Things a visitor may well ask after that this record does not name. A
 * question about one is answered with plain silence, and its spelling is never
 * "mended" into something the record does hold ("Scala" is one letter from
 * "SCADA"). Anything here that the record comes to name is dropped from the
 * list by itself.
 */
export const OUTSIDE =
  'rust golang ruby rails swift kotlin scala perl haskell elixir erlang clojure lua dart matlab julia cobol fortran assembly objective vue svelte nextjs nuxt django laravel ' +
  'symfony jquery redux graphql tailwind bootstrap webpack elasticsearch cassandra neo4j sqlite oracle mariadb mssql couchbase redshift bigquery databricks airflow dbt flink ' +
  'rabbitmq nats pulsar tableau powerbi looker grafana prometheus datadog splunk jenkins ansible puppet chef helm argo circleci gitlab bitbucket heroku netlify firebase supabase ' +
  'keras jax xgboost lightgbm opencv spacy nltk ignition siemens wonderware dnp3 profinet ethercat bacnet labview solidity ethereum unity unreal android ios salesforce sap ' +
  'sharepoint excel powerpoint photoshop wordpress shopify reinforcementlearning timeseries reactnative ' +
  // (Names a controls or platform posting asks for, met when whole postings began to be read.)
  'autocad vmware hyperv codesys profibus citect studio5000 tiaportal activedirectory windowsserver';

/**
 * Things said in several words that the record, or a visitor, says in one. A
 * run of words on the left is read as the word on the right; what the visitor
 * typed is still what is shown back to them.
 */
export const PHRASES: { [said: string]: string } = {
  'natural language processing': 'NLP',
  'large language models': 'LLM',
  'large language model': 'LLM',
  'language models': 'LLM',
  'language model': 'LLM',
  'generative AI': 'LLM',
  'continuous integration': 'CI/CD',
  'continuous delivery': 'CI/CD',
  'continuous deployment': 'CI/CD',
  'amazon web services': 'AWS',
  'google cloud platform': 'GCP',
  'google cloud': 'GCP',
  'programmable logic controllers': 'PLC',
  'programmable logic controller': 'PLC',
  'human machine interface': 'HMI',
  'retrieval augmented generation': 'RAG',
  'test driven development': 'TDD',
  'dot net': '.NET',
  'react js': 'React',
  'sql server': 'mssql',
  'studio 5000': 'studio5000',
  'tia portal': 'tiaportal',
  'active directory': 'activedirectory',
  'windows server': 'windowsserver',
  'hyper v': 'hyperv',
  'ms sql': 'mssql',
  'power bi': 'powerbi',
  'next js': 'nextjs',
  'vue js': 'vue',
  'ruby on rails': 'rails',
  'objective c': 'objective',
  'computer vision': 'opencv',
  'react native': 'reactnative',
  'reinforcement learning': 'reinforcementlearning',
  'time series': 'timeseries',
  'big data': 'bigdata',
  'version control': 'vcs',
  'infrastructure as code': 'iac',
  'unit tests': 'testing',
  'unit testing': 'testing',
  'unit test': 'testing',
  'message queue': 'queue',
  'message queues': 'queue',
  'data warehouse': 'warehouse',
  'data warehousing': 'warehouse',
  'neural networks': 'neural',
  'neural network': 'neural',
  'smart contracts': 'solidity',
  'smart contract': 'solidity',
};

/** Asking how to reach him, in words that would otherwise read as something else ("How can I hire him?"). */
export const HOW_TO_REACH = /\bhow (can|do|could|should|would|may) (i|we|one|you)\b.*\b(hire|reach|contact|talk|speak|write|get (in touch|hold))\b|\b(download|copy of|pdf)\b.*\b(resume|résumé|cv)\b|\b(resume|résumé|cv)\b.*\b(download|pdf|copy)\b/;

/** Asking where on this site something is shown. */
export const ON_THE_MAP = /\bwhere (can|do|could|would|should) (i|we|one)\b.*\b(see|find|look|watch|try)\b|\bshow me\b|\b(demo|demos|working system)\b|\bon (this|the) (site|map|page)\b/;

/** Asking where he works, or worked, in words that are otherwise all scaffolding. */
export const AT_PRESENT = /\b(does|is) he\b.*\b(work|working|do|doing|employed)\b|\bwhere is he (now|working|employed)\b|\bwhat does he do\b/;
export const IN_THE_PAST = /\b(did|has) he\b.*\b(work|worked|do|done)\b|\bwhere (did|has) he\b/;

/** What no résumé holds. A question that touches one of these is met with silence, and the reason. */
export const UNWRITTEN: { about: string; when: RegExp }[] = [
  { about: 'what he is paid, or would ask', when: /\b(salary|salaries|compensation|wages?|pay|paid|ctc|stipend)\b/ },
  {
    about: 'his visa or his right to work',
    when: /\b(visa|sponsor\w*|citizen\w*|green card|work (authori[sz]ation|permit)|authori[sz]ed to work|h-?1b|opt|cpt|immigration|security clearance|clearance)\b/,
  },
  {
    about: 'where he lives, or would move to',
    when: /\bhe (live|lives|living|stay|stays|reside|resides)\b|\bwhere (is|was) he (based|located|from)\b|\b(location|located|hometown|home town|relocat\w*|address|which (city|country|state))\b/,
  },
  { about: 'whether he would work remotely', when: /\b(remote|remotely|on-?site|hybrid|in[- ]office|work from home|wfh)\b/ },
  { about: 'when he could start', when: /\b(availab\w+|notice period|start date|how soon|when can he (start|join))\b/ },
  { about: 'his telephone', when: /\b(phone|telephone|cell ?phone|mobile number|whatsapp)\b/ },
  {
    about: 'his age or his family',
    when: /\b(how old|age|birthday|born|married|wife|girlfriend|family|kids|children|religion|religious|gender|pronouns?|nationality|ethnicity|height|weight)\b/,
  },
  { about: 'what he does when he is not working', when: /\b(hobby|hobbies|free time|spare time|for fun|favou?rite|outside (of )?work|personal life)\b/ },
  { about: 'his weaknesses; no résumé does', when: /\b(weakness\w*|flaws?|shortcomings?|bad at|worst|failures?|fired)\b/ },
];

/** Questions put to the raven about the raven. */
export const OF_HIMSELF =
  /\b(who|what) (are|r) (you|u)\b|\byour name\b|\bare you\b|\bhow (do|were|are) you\b|\bwhat can (you|i) (do|ask)\b|\bwhat (should|do) i ask\b|^help\b|\b(this|the) (thing|bot|chatbot|assistant|chat|raven|tree)\b|\b(what|which) (model|llm)\b|\bunder the hood\b/;

/** Thanks, and farewells. */
export const THANKS = /^(thanks|thank you|thank u|thx|ty|cheers|great|nice|cool|ok|okay|bye|goodbye|farewell|good night)\b[\s!.,]*(a lot|very much|so much|raven|friend)?[\s!.,]*$/;

export const GREETING = /^(hi|hello|hey|greetings|good (morning|evening|afternoon|day)|yo|howdy|hola|sup|well met)\b[\s!.,]*(there|raven|friend)?[\s!.,]*$/;
