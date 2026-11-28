import type { Work } from './types';

/** Projects, as listed on the résumé. */
export const works: Work[] = [
  {
    id: 'collab-platform',
    name: 'Distributed Real-Time Collaboration Platform',
    stack: ['Node.js', 'TypeScript', 'Socket.io', 'Redis', 'PostgreSQL', 'React', 'Slate.js', 'Nginx'],
    place: 'kings-landing',
    roles: ['software'],
    deeds: [
      'Built a real-time collaborative text editor (Node.js, WebSockets, Redis, PostgreSQL) with CRDT-based conflict resolution for concurrent editing.',
      'Designed scalable backend architecture with event-driven services and Redis pub/sub, reducing synchronization latency by 40%.',
    ],
  },
  {
    id: 'risk-routing',
    name: 'Risk-Aware Graph Routing System',
    stack: ['Python', 'Graph Optimization', 'Algorithm Design', 'Docker', 'Kubernetes'],
    repo: 'https://github.com/Hirak26/risk-aware-graph-routing',
    place: 'crossroads',
    roles: ['software', 'data'],
    deeds: [
      'Built a risk-aware routing engine modeling networks as weighted graphs with probabilistic risk propagation, using modified Dijkstra/A* search with risk-augmented cost functions for scalable path selection under uncertainty.',
    ],
  },
  {
    id: 'fake-news',
    name: 'Fake News Detection using NLP and Deep Learning',
    stack: ['Python', 'scikit-learn', 'HuggingFace Transformers', 'BERT', 'Streamlit'],
    repo: 'https://github.com/Hirak26/Fake-News-Detector',
    place: 'dragonstone',
    roles: ['ai'],
    deeds: [
      'Built an end-to-end NLP pipeline to classify news articles as real or fake using TF-IDF baselines and a fine-tuned BERT transformer model.',
      'Evaluated models using accuracy, precision, recall, and F1-score, and deployed an interactive Streamlit app for real-time predictions.',
    ],
  },
];
