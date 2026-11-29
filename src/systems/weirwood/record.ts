// The record, cut into passages.
//
// Everything the raven may say about Hirak comes from here, and everything
// here comes from src/content: the résumé's own sentences where it has
// sentences (the deeds of each post, the summary), and its fields set out in
// one plain line where it has fields (who, where, from when to when). Nothing
// is added. A change to the content changes the passages, and so the answers.

import { chain, chronicle, honors, profile, realm, roles, schooling, works } from '../../content';
import type { PlaceId, RoleId } from '../../content';

export type Shelf = 'about' | 'roles' | 'experience' | 'projects' | 'skills' | 'education' | 'honours' | 'contact' | 'site';

export interface Passage {
  id: string;
  shelf: Shelf;
  /** Where it stands in the record, for a reader: "Experience · Mercor". */
  heading: string;
  /** How the raven leads into it when he quotes it: "At Mercor". */
  lead: string;
  /** The passage itself. */
  text: string;
  /** Words around it that it should also be found by, though they are not its text: whose post, which project, with what. */
  around: string;
  /** What it belongs to: "post:mercor", "work:fake-news", "link:backend", "school:purdue-university", "role:data", "place:the-wall". */
  of?: string;
  /** Where on the map it is told. */
  place?: PlaceId;
  roles?: RoleId[];
  /** For a passage that is an address: where it leads. */
  links?: { label: string; href: string }[];
}

/** Something a question can be about by name. */
export interface Topic {
  id: string;
  kind: 'post' | 'work' | 'school' | 'role' | 'place' | 'link';
  /** What the record calls it. */
  name: string;
  /** How it reads in the middle of a sentence, where that differs: "the Gary Sanitary District". */
  spoken?: string;
  /** Its passages, the one that introduces it first. */
  passages: string[];
  place?: PlaceId;
}

export interface Archive {
  passages: Passage[];
  topics: Topic[];
}

const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const until = (end: string) => (end === 'Present' ? 'the present' : end);

/** An employer as it reads after "at": "the Gary Sanitary District", but plain "Mercor". */
const the = (org: string) => (/(District|Institute)$/.test(org) ? `the ${org}` : org);

/** The names of the systems that run at each place, for the passage about the place. They are told here in the record's own plain words. */
export type Running = Partial<{ [place in PlaceId]: { name: string; plain: string } }>;

export function writeRecord(running: Running = {}): Archive {
  const passages: Passage[] = [];
  const topics: Topic[] = [];
  const add = (passage: Passage) => {
    passages.push(passage);
    return passage.id;
  };

  add({ id: 'about:plain', shelf: 'about', heading: 'About', lead: 'In a line', text: profile.plain, around: profile.name });
  add({ id: 'about:summary', shelf: 'about', heading: 'About', lead: 'In sum', text: profile.summary, around: profile.name });

  add({
    id: 'contact',
    shelf: 'contact',
    heading: 'Contact',
    lead: 'To reach him',
    text: `Send a raven to ${profile.email}. He is also on ${profile.links.map((link) => `${link.label} (${link.href.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, '')})`).join(' and ')}.`,
    around: 'contact email address reach hire',
    place: 'iron-throne',
    links: [{ label: profile.email, href: `mailto:${profile.email}` }, ...profile.links],
  });

  for (const role of roles) {
    const id = add({
      id: `role:${role.id}`,
      shelf: 'roles',
      heading: `Roles · ${role.title}`,
      lead: `As a ${role.title}`,
      text: role.pitch,
      around: [role.title, ...role.alsoKnownAs].join(', '),
      of: `role:${role.id}`,
      roles: [role.id],
    });
    topics.push({ id: `role:${role.id}`, kind: 'role', name: role.title, passages: [id] });
  }

  for (const post of chronicle) {
    const of = `post:${post.id}`;
    const common = { shelf: 'experience' as const, heading: `Experience · ${post.org}`, lead: `At ${the(post.org)}`, of, place: post.place, roles: post.roles };
    const ids = [
      add({
        ...common,
        id: of,
        text: `${post.role} at ${the(post.org)}${post.note ? ` (${post.note.toLowerCase()})` : ''}, ${post.start} to ${until(post.end)}.`,
        around: '',
      }),
      ...post.deeds.map((deed, at) => add({ ...common, id: `${of}:${at + 1}`, text: deed, around: `${post.org}, ${post.role}` })),
    ];
    topics.push({ id: of, kind: 'post', name: post.org, spoken: the(post.org), passages: ids, place: post.place });
  }

  for (const work of works) {
    const of = `work:${work.id}`;
    const common = { shelf: 'projects' as const, heading: `Projects · ${work.name}`, lead: `In the ${work.name.replace(/ using .*/, '')} project`, of, place: work.place, roles: work.roles };
    const ids = [
      add({
        ...common,
        id: of,
        text: `${work.name}, a project built with ${work.stack.join(', ')}.`,
        around: '',
        ...(work.repo ? { links: [{ label: work.repo.replace('https://', ''), href: work.repo }] } : {}),
      }),
      ...work.deeds.map((deed, at) => add({ ...common, id: `${of}:${at + 1}`, text: deed, around: `${work.name}, ${work.stack.join(', ')}` })),
    ];
    topics.push({ id: of, kind: 'work', name: work.name, spoken: `the ${work.name.replace(/ using .*/, '')}`, passages: ids, place: work.place });
  }

  for (const link of chain) {
    const of = `link:${link.id}`;
    const id = add({
      id: of,
      shelf: 'skills',
      heading: `Skills · ${link.discipline}`,
      lead: 'Among his skills',
      text: `${link.discipline}: ${link.skills.join(', ')}.`,
      around: '',
      of,
      place: 'citadel',
    });
    topics.push({ id: of, kind: 'link', name: link.discipline, passages: [id], place: 'citadel' });
  }

  for (const school of schooling) {
    const of = `school:${slug(school.school)}`;
    const common = { shelf: 'education' as const, heading: `Education · ${school.school}`, lead: `At ${school.school}`, of, place: 'citadel' as const };
    const ids = [
      add({
        ...common,
        id: of,
        text: `${school.degree} in ${school.field}, ${school.school}, ${school.start} to ${school.end}. GPA ${school.gpa}.`,
        around: 'degree education studied graduated',
      }),
    ];
    if (school.coursework) {
      ids.push(add({ ...common, id: `${of}:courses`, text: `Coursework at ${school.school}: ${school.coursework.join(', ')}.`, around: 'courses classes studied' }));
    }
    topics.push({ id: of, kind: 'school', name: school.school, passages: ids, place: 'citadel' });
  }

  honors.forEach((honor, at) => {
    add({
      id: `honour:${at + 1}`,
      shelf: 'honours',
      heading: 'Certifications and activities',
      lead: 'Among his certifications and activities',
      text: honor,
      around: '',
      place: 'citadel',
    });
  });

  for (const place of realm) {
    const system = running[place.id];
    const of = `place:${place.id}`;
    const id = add({
      id: of,
      shelf: 'site',
      heading: `This site · ${place.name}`,
      lead: 'On this map',
      text: `${place.name} · ${place.plain}. ${place.holds}` + (system ? ` Running there: ${system.name} (${system.plain}).` : ''),
      around: '',
      of,
      place: place.id,
    });
    topics.push({ id: of, kind: 'place', name: place.name, passages: [id], place: place.id });
  }

  return { passages, topics };
}
