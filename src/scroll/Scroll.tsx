import type { CSSProperties, ReactNode } from 'react';
import { systems } from '../systems/registry';
import { chain, chronicle, disclaimer, honors, profile, realm, roles, schooling, works } from '../content';
import type { PlaceId, Quote } from '../content';
import portrait from '../assets/portrait.webp';
import { Diagnostics } from '../system/Diagnostics';
import { Emblem } from './Emblem';
import { Margins } from './Margins';

const places = new Map(realm.map((place) => [place.id, place]));

// The last stop, the Iron Throne, is the contact chapter itself, so the
// charted list ends one short of it.
const stops = realm.filter((place) => place.id !== 'iron-throne');

function placeOf(id: PlaceId) {
  const place = places.get(id);
  if (!place) throw new Error(`No such place on the map: ${id}`);
  return place;
}

function Epigraph({ quote }: { quote: Quote }) {
  return (
    <figure className="epigraph">
      <blockquote>{quote.text}</blockquote>
      <figcaption>
        <cite>{quote.source}</cite>
        {quote.gloss && <span className="gloss">{quote.gloss}</span>}
      </figcaption>
    </figure>
  );
}

/** Where on the map an entry lives, with the plain meaning beside it. */
function PlaceTag({ id }: { id: PlaceId }) {
  const place = placeOf(id);
  return (
    <p className="place-tag">
      <b>{place.name}</b> · {place.plain}
    </p>
  );
}

function Chapter(props: { id: string; title: string; plain: string; quote?: Quote; children: ReactNode }) {
  return (
    <section className="chapter" id={props.id} aria-labelledby={`${props.id}-title`}>
      <h2 id={`${props.id}-title`}>
        <span>
          {props.title}
          <span className="plain">{props.plain}</span>
        </span>
      </h2>
      {props.quote && <Epigraph quote={props.quote} />}
      {props.children}
    </section>
  );
}

function Deeds({ items }: { items: string[] }) {
  return (
    <ul className="deeds">
      {items.map((deed) => (
        <li key={deed}>{deed}</li>
      ))}
    </ul>
  );
}

const NUMBERS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];

/** The places that run a working system, in the order of the map. */
const running = realm.flatMap((place) => {
  const system = systems[place.id];
  return system ? [{ place, system }] : [];
});

export function Scroll({ onOpen, resting = false }: { onOpen?(place: PlaceId): void; resting?: boolean }) {
  return (
    <>
      <a className="skip" href="#chronicle" inert={resting}>
        Skip to experience
      </a>
      <Margins resting={resting} />
      <main className="scroll" inert={resting}>
        <header className="masthead">
          <Emblem className="emblem" />
          <p className="house">{profile.house}</p>
          <h1>{profile.name}</h1>
          <p className="titles">
            {profile.styledName}, {profile.titles.join(', ')}
          </p>
          <p className="plainly">{profile.plain}</p>
          <p className="words">{profile.words}</p>
          <ul className="ways">
            <li>
              <a href={`mailto:${profile.email}`}>{profile.email}</a>
            </li>
            {profile.links.map((link) => (
              <li key={link.href}>
                <a href={link.href} rel="me noopener">
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
          <figure className="likeness">
            <img src={portrait} alt="Hirak Modi, painted in oils" width={520} height={650} loading="lazy" />
          </figure>
          <p className="summary">{profile.summary}</p>
        </header>

        <Epigraph quote={profile.thesis} />

        <nav className="run-them" aria-label="Working systems">
          <p>
            {NUMBERS[running.length] ?? running.length} working systems, each a small real program that runs in your browser. Open any of them here, or find them on the map.
          </p>
          <ul>
            {running.map(({ place, system }) => (
              <li key={place.id}>
                <button type="button" onClick={() => onOpen?.(place.id)}>
                  <b>{system.name}</b>
                  <span>{place.plain}</span>
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <Chapter id="seats" title="A Seat at Your Council" plain="Roles sought">
          <ul className="seats">
            {roles.map((role) => (
              <li className="seat" key={role.id}>
                <p className="seat-title">{role.realmTitle}</p>
                <h3>{role.title}</h3>
                <p className="pitch">{role.pitch}</p>
                <p className="aka">Also: {role.alsoKnownAs.join(' · ')}</p>
              </li>
            ))}
          </ul>
        </Chapter>

        <Chapter id="chronicle" title="The Chronicle" plain="Experience">
          {chronicle.map((post) => (
            <article className="entry" key={post.id}>
              <header>
                <h3>{post.role}</h3>
                <p className="when">
                  {post.start} – {post.end}
                </p>
                <p className="org">
                  {post.org}
                  {post.note && ` (${post.note})`}
                </p>
                <PlaceTag id={post.place} />
              </header>
              <Deeds items={post.deeds} />
            </article>
          ))}
        </Chapter>

        <Chapter id="works" title="Great Works" plain="Projects">
          {works.map((work) => (
            <article className="entry" key={work.id}>
              <header>
                <h3>{work.name}</h3>
                <PlaceTag id={work.place} />
                <ul className="stack" aria-label="Built with">
                  {work.stack.map((tool) => (
                    <li key={tool}>{tool}</li>
                  ))}
                </ul>
              </header>
              <Deeds items={work.deeds} />
              {work.repo && (
                <a className="repo" href={work.repo} rel="noopener">
                  {work.repo.replace('https://', '')}
                </a>
              )}
            </article>
          ))}
        </Chapter>

        <Chapter id="chain" title="The Maester’s Chain" plain="Skills" quote={placeOf('citadel').quote}>
          <p className="lede">
            A maester forges one link for every discipline he masters, each from a different metal.
          </p>
          <ol className="chain">
            {chain.map((link) => (
              <li className="link" key={link.id} style={{ '--metal': link.hue } as CSSProperties}>
                <span className="ring" aria-hidden="true" />
                <div>
                  <h3>{link.discipline}</h3>
                  <p className="metal">
                    {link.metal}, for {link.lore}
                  </p>
                  <p className="skills">{link.skills.join(' · ')}</p>
                </div>
              </li>
            ))}
          </ol>
        </Chapter>

        <Chapter id="learning" title="The Citadel" plain="Education">
          {schooling.map((school) => (
            <article className="entry" key={school.school}>
              <header>
                <h3>
                  {school.degree}, {school.field}
                </h3>
                <p className="when">
                  {school.start} – {school.end}
                </p>
                <p className="org">
                  {school.school} · GPA {school.gpa}
                </p>
              </header>
              {school.coursework && (
                <p className="coursework">
                  <b>Coursework:</b> {school.coursework.join(', ')}
                </p>
              )}
            </article>
          ))}
        </Chapter>

        <Chapter id="honors" title="Honors" plain="Certifications and activities">
          <ul className="honors">
            {honors.map((honor) => (
              <li key={honor}>{honor}</li>
            ))}
          </ul>
        </Chapter>

        <Chapter id="realm" title="The Realm, Charted" plain="What runs where">
          <p className="lede">
            Each stop on the map holds one part of the record, and most of them run a working system
            you can try.
          </p>
          <ol className="atlas">
            {stops.map((place) => {
              const system = systems[place.id];
              return (
              <li key={place.id} id={`place-${place.id}`}>
                <h3>
                  {place.name} <span className="plain">{place.plain}</span>
                </h3>
                <p>{place.holds}</p>
                {place.runs && (
                  <p className="runs">
                    <b>{system ? 'Runs here' : 'In the making'}</b> {place.runs}
                  </p>
                )}
                {system && (
                  <p className="open-system">
                    <button type="button" onClick={() => onOpen?.(place.id)}>
                      {system.invitation}
                    </button>
                  </p>
                )}
                <p className="line">
                  “{place.quote.text}” <cite>{place.quote.source}</cite>
                </p>
              </li>
              );
            })}
          </ol>
        </Chapter>

        <Chapter id="raven" title="Send a Raven" plain="Contact" quote={placeOf('iron-throne').quote}>
          <div className="raven">
            <PlaceTag id="iron-throne" />
            <a className="address" href={`mailto:${profile.email}`}>
              {profile.email}
            </a>
            <ul className="ways">
              {profile.links.map((link) => (
                <li key={link.href}>
                  <a href={link.href} rel="me noopener">
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </Chapter>

        <footer className="colophon">
          <p>{disclaimer}</p>
          <Diagnostics />
        </footer>
      </main>
    </>
  );
}
