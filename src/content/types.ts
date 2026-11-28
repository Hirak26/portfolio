// The shape of everything the site knows about Hirak.
//
// Facts come from the résumé only. The realm (places, quotes, titles) is the
// storytelling layer on top; it never changes a fact, and every themed label
// carries a plain one beside it so a reader in a hurry is never left guessing.

/** The four kinds of role this portfolio is aimed at. */
export type RoleId = 'software' | 'data' | 'ai' | 'controls';

/** Stops on the map. */
export type PlaceId =
  | 'winterfell'
  | 'kings-landing'
  | 'riverlands'
  | 'dragonstone'
  | 'the-wall'
  | 'water-gardens'
  | 'crossroads'
  | 'citadel'
  | 'braavos'
  | 'street-of-steel'
  | 'weirwood'
  | 'iron-throne';

export interface Quote {
  text: string;
  /** Who said it, or whose words they are. */
  source: string;
  /** One plain sentence tying the line to the engineering at this stop. */
  gloss?: string;
}

export interface Role {
  id: RoleId;
  /** Job title as a recruiter would search for it. */
  title: string;
  /** Neighbouring job titles the same experience fits. */
  alsoKnownAs: string[];
  /** The role's name inside the realm. */
  realmTitle: string;
  /** One sentence of evidence, drawn from the résumé. */
  pitch: string;
}

export interface Post {
  id: string;
  role: string;
  org: string;
  /** e.g. "Contract" */
  note?: string;
  start: string;
  end: string;
  current: boolean;
  deeds: string[];
  place: PlaceId;
  roles: RoleId[];
}

export interface Work {
  id: string;
  name: string;
  stack: string[];
  deeds: string[];
  repo?: string;
  place: PlaceId;
  roles: RoleId[];
}

export interface ChainLink {
  id: string;
  /** Résumé category, unchanged. */
  discipline: string;
  /** The metal a maester would forge this link from. */
  metal: string;
  /** What that metal stands for at the Citadel, or in this house's reckoning. */
  lore: string;
  /** CSS colour used to draw the link. */
  hue: string;
  skills: string[];
}

export interface Schooling {
  degree: string;
  field: string;
  school: string;
  gpa: string;
  start: string;
  end: string;
  coursework?: string[];
}

export interface Place {
  id: PlaceId;
  name: string;
  /** Plain-language label for what this stop is about. */
  plain: string;
  /** What a visitor finds here. */
  holds: string;
  /** The working system planned for this stop, if any. */
  runs?: string;
  quote: Quote;
}

export interface Profile {
  name: string;
  house: string;
  words: string;
  styledName: string;
  titles: string[];
  plain: string;
  summary: string;
  thesis: Quote;
  email: string;
  links: { label: string; href: string }[];
}
