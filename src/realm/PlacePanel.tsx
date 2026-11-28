// What a visitor reads once the camera has flown in to a place: its part of
// the record, laid on the table as a page.

import { useEffect, useRef } from 'react';
import { chain, chronicle, profile, realm, roles, schooling, works } from '../content';
import type { PlaceId, Post, Work } from '../content';
import portrait from '../assets/portrait.webp';
import { systems } from '../systems/registry';

const order = realm.map((place) => place.id);
const placeById = new Map(realm.map((place) => [place.id, place]));

function PostEntry({ post }: { post: Post }) {
  return (
    <article className="panel-entry">
      <h3>{post.role}</h3>
      <p className="panel-meta">
        {post.org}
        {post.note && ` (${post.note})`} · {post.start} – {post.end}
      </p>
      <ul>
        {post.deeds.map((deed) => (
          <li key={deed}>{deed}</li>
        ))}
      </ul>
    </article>
  );
}

function WorkEntry({ work }: { work: Work }) {
  return (
    <article className="panel-entry">
      <h3>{work.name}</h3>
      <p className="panel-meta">{work.stack.join(' · ')}</p>
      <ul>
        {work.deeds.map((deed) => (
          <li key={deed}>{deed}</li>
        ))}
      </ul>
      {work.repo && (
        <p className="panel-link">
          <a href={work.repo} rel="noopener">
            {work.repo.replace('https://', '')}
          </a>
        </p>
      )}
    </article>
  );
}

/** Winterfell: who he is, under his portrait. */
function Introduction() {
  return (
    <>
      <figure className="panel-portrait">
        <img src={portrait} alt="Hirak Modi, painted in oils" width={520} height={650} />
        <figcaption>
          {profile.styledName}
          <span>{profile.words}</span>
        </figcaption>
      </figure>
      <p className="panel-lede">{profile.summary}</p>
      <article className="panel-entry">
        <h3>He would serve as</h3>
        <ul className="panel-seats">
          {roles.map((role) => (
            <li key={role.id}>
              <b>{role.title}</b>
              <span>{role.pitch}</span>
            </li>
          ))}
        </ul>
      </article>
    </>
  );
}

/** The Citadel: where he studied, and the chain he forged there. */
function Learning() {
  return (
    <>
      {schooling.map((school) => (
        <article className="panel-entry" key={school.school}>
          <h3>
            {school.degree}, {school.field}
          </h3>
          <p className="panel-meta">
            {school.school} · GPA {school.gpa} · {school.start} – {school.end}
          </p>
          {school.coursework && <p>{school.coursework.join(', ')}</p>}
        </article>
      ))}
      <article className="panel-entry">
        <h3>The maester’s chain</h3>
        <ul className="panel-chain">
          {chain.map((link) => (
            <li key={link.id} style={{ '--metal': link.hue } as React.CSSProperties}>
              <b>{link.discipline}</b>
              <span>{link.skills.join(' · ')}</span>
            </li>
          ))}
        </ul>
      </article>
    </>
  );
}

/** The Iron Throne: how to reach him. */
function Contact() {
  return (
    <article className="panel-entry panel-contact">
      <a className="panel-address" href={`mailto:${profile.email}`}>
        {profile.email}
      </a>
      <ul>
        {profile.links.map((link) => (
          <li key={link.href}>
            <a href={link.href} rel="me noopener">
              {link.label}
            </a>
          </li>
        ))}
      </ul>
    </article>
  );
}

/** The Street of Steel: how the thing in front of the visitor was made. */
function Forge() {
  return (
    <article className="panel-entry">
      <h3>How this map was forged</h3>
      <ul>
        <li>Every model, texture and motion here is generated in code when the page loads. Nothing was downloaded: no 3D files, no images but his portrait.</li>
        <li>Drawn with WebGPU where the browser has it, WebGL 2 where it does not, from one set of shaders.</li>
        <li>Each castle is a single mesh; a vertex shader moves every wall, tower and roof into place on its own cue.</li>
        <li>The gears are real gear trains: tooth counts set their ratios, and a unit test checks that their teeth stay meshed.</li>
        <li>The whole record is also plain HTML underneath, for search engines, screen readers and devices that cannot draw this.</li>
      </ul>
    </article>
  );
}

export function PlacePanel(props: {
  id: PlaceId;
  /** Fly back to the whole map. */
  onClose(): void;
  /** Fly on to another place. */
  onGo(id: PlaceId): void;
  /** Leave the realm for this place's entry in the scroll. */
  onReadScroll(id: PlaceId): void;
  /** Open this place's working system, if it has one built. */
  onOpen(id: PlaceId): void;
}) {
  const { id, onClose, onGo, onReadScroll, onOpen } = props;
  const system = systems[id];
  const place = placeById.get(id);
  const heading = useRef<HTMLHeadingElement>(null);

  // Hand keyboard and screen-reader users the new page as it arrives.
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [id]);

  if (!place) return null;
  const at = order.indexOf(id);
  const before = placeById.get(order[(at - 1 + order.length) % order.length] as PlaceId);
  const after = placeById.get(order[(at + 1) % order.length] as PlaceId);
  const posts = chronicle.filter((post) => post.place === id);
  const made = works.filter((work) => work.place === id);
  const special = id === 'winterfell' || id === 'citadel' || id === 'iron-throne' || id === 'street-of-steel';

  return (
    <aside className="place-panel" aria-labelledby="place-panel-title">
      <div className="panel-scroll">
        <p className="panel-plain">{place.plain}</p>
        <h2 id="place-panel-title" ref={heading} tabIndex={-1}>
          {place.name}
        </h2>
        <blockquote className="panel-quote">
          “{place.quote.text}”<cite>{place.quote.source}</cite>
        </blockquote>
        {place.quote.gloss && <p className="panel-gloss">{place.quote.gloss}</p>}

        {/* A place whose working system is built says so first: it is the best thing on the page. */}
        {system && (
          <div className="panel-runs panel-live">
            <b>Running here</b>
            <p>
              <strong>{system.name}.</strong> {system.plain}.
            </p>
            <button type="button" onClick={() => onOpen(id)}>
              {system.invitation}
            </button>
          </div>
        )}

        {id === 'winterfell' && <Introduction />}
        {posts.map((post) => (
          <PostEntry post={post} key={post.id} />
        ))}
        {made.map((work) => (
          <WorkEntry work={work} key={work.id} />
        ))}
        {id === 'citadel' && <Learning />}
        {id === 'iron-throne' && <Contact />}
        {id === 'street-of-steel' && <Forge />}
        {!special && posts.length === 0 && made.length === 0 && <p className="panel-lede">{place.holds}</p>}

        {!system && place.runs && (
          <p className="panel-runs">
            <b>Still on the anvil</b>
            {place.runs}
          </p>
        )}

        <p className="panel-link">
          <a
            href={`#place-${id}`}
            onClick={(event) => {
              event.preventDefault();
              onReadScroll(id);
            }}
          >
            Read this in the scroll
          </a>
        </p>
      </div>

      <nav className="panel-nav" aria-label="Other places">
        {before && (
          <button type="button" onClick={() => onGo(before.id)} aria-label={`Previous place: ${before.name}`}>
            ← {before.name}
          </button>
        )}
        <button type="button" className="panel-back" onClick={onClose}>
          The whole map
        </button>
        {after && (
          <button type="button" onClick={() => onGo(after.id)} aria-label={`Next place: ${after.name}`}>
            {after.name} →
          </button>
        )}
      </nav>
    </aside>
  );
}
