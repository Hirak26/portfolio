import type { Profile, Role } from './types';

export const profile: Profile = {
  name: 'Hirak Modi',
  house: 'House Modi',
  // After House Baratheon's "Ours Is the Fury".
  words: 'Ours Is the Uptime',
  styledName: 'Hirak of House Modi',
  titles: [
    'First of His Name',
    'Builder of Pipelines',
    'Tamer of Models',
    'Warden of the Waterworks',
    'Breaker of Bugs',
  ],
  plain:
    'Software engineer working across data pipelines, AI/ML systems and industrial control (SCADA/OT).',
  summary:
    'Hirak holds an M.S. in Computer Science from Purdue University. He spent two years building ' +
    'data pipelines and cloud microservices at CloudFinity, then researched AI-driven intrusion ' +
    'detection for industrial control systems. Today he evaluates AI coding agents at Mercor and ' +
    'programs SCADA and PLC systems at the Gary Sanitary District.',
  thesis: {
    text: 'Any man who must say ‘I am the king’ is no true king.',
    source: 'Tywin Lannister',
    gloss: 'So this site does not claim skills. It runs them.',
  },
  email: 'hirak.modi2025@gmail.com',
  links: [
    { label: 'GitHub', href: 'https://github.com/Hirak26' },
    { label: 'LinkedIn', href: 'https://www.linkedin.com/in/hirak-modi-6a08181b4/' },
  ],
};

export const roles: Role[] = [
  {
    id: 'software',
    title: 'Software Engineer',
    alsoKnownAs: ['Backend Engineer', 'Full-Stack Engineer', 'Cloud Engineer'],
    realmTitle: 'Hand of the King',
    pitch:
      'Cloud-native microservices and REST APIs in Python and Node.js on AWS and Kubernetes, ' +
      'serving thousands of daily requests with 40% higher throughput.',
  },
  {
    id: 'data',
    title: 'Data Engineer',
    alsoKnownAs: ['Data Platform Engineer', 'Analytics Engineer', 'ETL Developer'],
    realmTitle: 'Keeper of Ravens and Rivers',
    pitch:
      'Pipelines on AWS, Kafka, Spark, Hive and Snowflake that cut data processing latency ' +
      'by 60–75% and made near real-time analytics possible.',
  },
  {
    id: 'ai',
    title: 'AI/ML Software Engineer',
    alsoKnownAs: ['Machine Learning Engineer', 'LLM Engineer', 'AI Evaluation Engineer'],
    realmTitle: 'Tamer of Dragons',
    pitch:
      'PyTorch and scikit-learn systems that lifted model accuracy 15–25%, and benchmark tasks ' +
      'that train and evaluate agentic AI coding assistants.',
  },
  {
    id: 'controls',
    title: 'Controls & SCADA Software Engineer',
    alsoKnownAs: [
      'SCADA Developer',
      'Automation Engineer',
      'Controls Engineer',
      'Industrial Software Engineer',
      'OT/ICS Security Engineer',
    ],
    realmTitle: 'Warden of the Waterworks',
    pitch:
      'Rockwell FactoryTalk SCADA/HMI and ControlLogix PLCs in a working treatment plant, backed by ' +
      'research on intrusion detection for Modbus/TCP and OPC-UA networks.',
  },
];
