import type { Schooling } from './types';

export const schooling: Schooling[] = [
  {
    degree: 'Master of Science',
    field: 'Computer Science',
    school: 'Purdue University',
    gpa: '3.8',
    start: 'August 2024',
    end: 'May 2026',
    coursework: [
      'Deep Learning',
      'NLP',
      'Topics in Data Science',
      'Algorithms',
      'Operating Systems',
      'Database Systems',
      'Software Engineering',
      'Statistical Computing',
    ],
  },
  {
    degree: 'Bachelor of Technology',
    field: 'Computer Science and Engineering',
    school: 'Indus University',
    gpa: '9.56/10',
    start: 'August 2020',
    end: 'May 2024',
  },
];

/** Certifications and activities, as listed on the résumé. */
export const honors: string[] = [
  'AWS Academy Cloud Foundations',
  'NeoFolks 2023 Tinkerthon',
  'SSIP Hackathon Finalist 2022',
  'Imagination Hunt Winner',
  'Technical Head, CESA (Computer Engineering Student Association), 2022–24',
  'WEFTEC 2025',
  'Science Policy Initiative at Notre Dame 2026',
  'MINeD Hackathon',
];
