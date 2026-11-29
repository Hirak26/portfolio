// What lies on the table either side of the scroll on a wide screen: to the
// left a chart of the realm, drawn from the same coastlines and sites as the
// war table itself; to the right the scroll's contents. Both are links into
// the page, so the margins are a way round it and not only something to look
// at. On screens with no room for them they are simply not shown.

import { realm } from '../content';
import { BOUNDS, ESSOS, ISLANDS, KINGSROAD, MAINLAND, RIVERS, SITES, WALL, ellipse, smoothClosed, type Point } from '../world/map/geography';

const CHAPTERS: { id: string; title: string; plain: string }[] = [
  { id: 'seats', title: 'A Seat at Your Council', plain: 'Roles sought' },
  { id: 'chronicle', title: 'The Chronicle', plain: 'Experience' },
  { id: 'works', title: 'Great Works', plain: 'Projects' },
  { id: 'chain', title: 'The Maester’s Chain', plain: 'Skills' },
  { id: 'learning', title: 'The Citadel', plain: 'Education' },
  { id: 'honors', title: 'Honors', plain: 'Certifications' },
  { id: 'realm', title: 'The Realm, Charted', plain: 'What runs where' },
  { id: 'raven', title: 'Send a Raven', plain: 'Contact' },
];

const closed = (points: readonly Point[]) => `M${points.map(([x, z]) => `${x.toFixed(2)},${z.toFixed(2)}`).join('L')}Z`;
const open = (points: readonly Point[]) => `M${points.map(([x, z]) => `${x.toFixed(2)},${z.toFixed(2)}`).join('L')}`;

const PAD = 0.45;
const VIEW = `${BOUNDS.minX - PAD} ${BOUNDS.minZ - PAD} ${BOUNDS.maxX - BOUNDS.minX + PAD * 2} ${BOUNDS.maxZ - BOUNDS.minZ + PAD * 2}`;
const LAND = [closed(smoothClosed(MAINLAND, 2)), closed(smoothClosed(ESSOS, 2)), ...ISLANDS.map((island) => closed(ellipse(island.at, island.rx, island.rz, island.turn, 14)))].join('');

/** The realm as a mapmaker's chart: coast, rivers, the Kingsroad, the Wall, and a numbered mark for each place. */
function Chart() {
  return (
    <svg className="chart" viewBox={VIEW} role="group" aria-label="A chart of the realm, with a numbered mark for each of its twelve places">
      <path className="chart-land" d={LAND} />
      {RIVERS.map((river, i) => (
        <path className="chart-river" d={open(river)} key={i} />
      ))}
      <path className="chart-road" d={open(KINGSROAD)} />
      <path className="chart-wall" d={`M${WALL.westX},${WALL.z}L${WALL.eastX},${WALL.z}`} />
      {/* North, for anyone who has not seen the map before. */}
      <g className="chart-north" transform={`translate(${BOUNDS.maxX - 0.9} ${BOUNDS.minZ + 1.3})`}>
        <path d="M0,-0.9L0.28,0.3L0,0.08L-0.28,0.3Z" />
        <text y="0.95">N</text>
      </g>
      {realm.map((place, i) => {
        const [x, z] = SITES[place.id].at;
        return (
          <a href={`#place-${place.id}`} key={place.id}>
            {/* (One string, not three pieces: React takes a title's text whole, and renders pieces differently on the server and in the browser.) */}
            <title>{`${place.name}: ${place.plain}`}</title>
            <circle cx={x} cy={z} r="0.4" />
            <text x={x} y={z}>
              {i + 1}
            </text>
          </a>
        );
      })}
    </svg>
  );
}

export function Margins({ resting = false }: { resting?: boolean }) {
  return (
    <>
      <aside className="margin margin-chart" aria-label="A chart of the realm" inert={resting}>
        <p className="margin-title">The Realm</p>
        <Chart />
        <p className="margin-note">Each number is a place, and a part of the record. They are listed opposite.</p>
      </aside>
      <nav className="margin margin-contents" aria-label="Contents" inert={resting}>
        <p className="margin-title">In this scroll</p>
        <ol className="margin-chapters">
          {CHAPTERS.map((chapter) => (
            <li key={chapter.id}>
              <a href={`#${chapter.id}`}>
                {chapter.title}
                <span>{chapter.plain}</span>
              </a>
            </li>
          ))}
        </ol>
        <p className="margin-title">On the chart</p>
        <ol className="margin-places">
          {realm.map((place) => (
            <li key={place.id}>
              <a href={`#place-${place.id}`}>
                {place.name}
                <span>{place.plain}</span>
              </a>
            </li>
          ))}
        </ol>
      </nav>
    </>
  );
}
