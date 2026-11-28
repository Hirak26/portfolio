// Build-time entry: renders the scroll to HTML and describes Hirak to search
// engines. Used only by scripts/prerender.mjs; never shipped to the browser.

import { StrictMode } from 'react';
import { renderToString } from 'react-dom/server';
import { App } from './App';
import { chain, chronicle, profile, roles, schooling } from './content';

export function renderScroll(): string {
  // On the server the app knows nothing about the device, so it renders the scroll alone.
  return renderToString(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

/** schema.org description of the person, for search engines. */
export function structuredData(): Record<string, unknown> {
  const current = chronicle.filter((post) => post.current);
  return {
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: profile.name,
    email: `mailto:${profile.email}`,
    description: profile.plain,
    jobTitle: roles.map((role) => role.title),
    sameAs: profile.links.map((link) => link.href),
    worksFor: current.map((post) => ({ '@type': 'Organization', name: post.org })),
    alumniOf: schooling.map((school) => ({ '@type': 'CollegeOrUniversity', name: school.school })),
    knowsAbout: chain.flatMap((link) => link.skills),
  };
}
