// A brass astrolabe set in a gear: the mark of a house that builds machines.
// Drawn from geometry rather than traced, so the same numbers can later drive
// the 3D model on the war table.

const TEETH = 16;
const POINTS = 8;

/** An eight-pointed compass star, long points on the axes. */
function starPath(long: number, short: number, waist: number): string {
  const pts: string[] = [];
  for (let i = 0; i < POINTS * 2; i++) {
    const angle = (i * Math.PI) / POINTS - Math.PI / 2;
    const tip = i % 2 === 0;
    const radius = tip ? (i % 4 === 0 ? long : short) : waist;
    pts.push(`${(Math.cos(angle) * radius).toFixed(2)},${(Math.sin(angle) * radius).toFixed(2)}`);
  }
  return `M${pts.join('L')}Z`;
}

export function Emblem({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="-60 -60 120 120"
      role="img"
      aria-label="The sigil of House Modi: a brass astrolabe set in a gear"
    >
      <g fill="currentColor">
        {Array.from({ length: TEETH }, (_, i) => (
          <rect key={i} x={-4.2} y={-57} width={8.4} height={11} rx={1.2} transform={`rotate(${(i * 360) / TEETH})`} />
        ))}
      </g>
      <g fill="none" stroke="currentColor">
        <circle r={45} strokeWidth={6.5} />
        <circle r={36} strokeWidth={1} />
        <circle r={31.5} strokeWidth={0.6} strokeDasharray="0.6 2.7" />
        {/* The rete: an off-centre ring, as on an astrolabe's face. */}
        <circle cy={7} r={20} strokeWidth={1.1} />
        <path d="M-31 0H31M0 -31V31" strokeWidth={0.6} />
      </g>
      <path d={starPath(27, 15, 5.2)} fill="currentColor" />
      <circle r={3.1} fill="var(--vellum-50, #f4ecd8)" />
      <circle r={1.3} fill="currentColor" />
    </svg>
  );
}
