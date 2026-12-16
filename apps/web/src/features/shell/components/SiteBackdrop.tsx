/**
 * The workspace backdrop: a line drawing of a site in progress (finished blocks, a block in frame, scaffolding and a
 * tower crane moving a beam), drawn in the text colour at very low strength so it reads in light and dark themes.
 * Decorative only: hidden from assistive tech, never takes clicks; the theme's reduced-motion rule stops the crane.
 */

const GROUND = 250;

/** A finished block: outline, floor lines and a window grid. */
function Block({ x, w, top, floors }: { x: number; w: number; top: number; floors: number }) {
  const h = GROUND - top;
  const floorH = h / floors;
  const cols = Math.max(2, Math.floor(w / 26));
  return (
    <g>
      <rect x={x} y={top} width={w} height={h} />
      {Array.from({ length: floors }, (_, f) =>
        Array.from({ length: cols }, (_, c) => (
          <rect key={`${f}-${c}`} x={x + 8 + c * ((w - 16) / cols)} y={top + f * floorH + floorH * 0.3} width={(w - 16) / cols - 8} height={floorH * 0.45} />
        )),
      )}
    </g>
  );
}

/** A block still in frame: columns and slabs, the top floors not yet poured. */
function Frame({ x, w, top, floors, built }: { x: number; w: number; top: number; floors: number; built: number }) {
  const floorH = (GROUND - top) / floors;
  const cols = 5;
  return (
    <g>
      {Array.from({ length: cols }, (_, c) => <line key={c} x1={x + (c * w) / (cols - 1)} y1={GROUND} x2={x + (c * w) / (cols - 1)} y2={GROUND - built * floorH - (c % 2 ? 0 : floorH * 0.6)} />)}
      {Array.from({ length: built + 1 }, (_, f) => <line key={f} x1={x - 4} y1={GROUND - f * floorH} x2={x + w + 4} y2={GROUND - f * floorH} strokeWidth={2} />)}
    </g>
  );
}

/** Scaffold: standards, ledgers and the diagonal braces. */
function Scaffold({ x, w, top }: { x: number; w: number; top: number }) {
  const lifts = Math.round((GROUND - top) / 24);
  return (
    <g strokeWidth={0.8}>
      {[0, w / 2, w].map((dx) => <line key={dx} x1={x + dx} y1={GROUND} x2={x + dx} y2={top} />)}
      {Array.from({ length: lifts + 1 }, (_, i) => <line key={i} x1={x} y1={GROUND - i * 24} x2={x + w} y2={GROUND - i * 24} />)}
      {Array.from({ length: lifts }, (_, i) => <line key={`d${i}`} x1={x + (i % 2 ? 0 : w / 2)} y1={GROUND - i * 24} x2={x + (i % 2 ? w / 2 : w)} y2={GROUND - (i + 1) * 24} />)}
    </g>
  );
}

const SHELL = 'site-backdrop pointer-events-none fixed bottom-0 right-0 z-0 w-full text-fg lg:w-[min(1180px,calc(100vw-15rem))]';

export function SiteBackdrop({ className = SHELL }: { className?: string }) {
  const mast = { x: 560, top: 40 };
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 1200 260"
      preserveAspectRatio="xMaxYMax meet"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.2}
      strokeLinecap="round"
    >
      <line x1={0} y1={GROUND} x2={1200} y2={GROUND} strokeWidth={2} />
      <Block x={30} w={150} top={150} floors={4} />
      <Block x={200} w={100} top={95} floors={6} />
      <Scaffold x={300} w={24} top={110} />
      <Block x={340} w={140} top={175} floors={3} />
      <Frame x={640} w={150} top={110} floors={6} built={4} />
      <Block x={930} w={130} top={165} floors={3} />
      <Block x={1080} w={100} top={120} floors={5} />

      {/* Tower crane: lattice mast, jib, counter-jib with its weight, ties to the cat head. */}
      <g>
        <line x1={mast.x - 8} y1={GROUND} x2={mast.x - 8} y2={mast.top} />
        <line x1={mast.x + 8} y1={GROUND} x2={mast.x + 8} y2={mast.top} />
        {Array.from({ length: 13 }, (_, i) => {
          const y = GROUND - i * 16;
          return <line key={i} x1={mast.x - 8} y1={y} x2={mast.x + 8} y2={y - 16} strokeWidth={0.8} />;
        })}
        <line x1={470} y1={mast.top} x2={940} y2={mast.top} strokeWidth={1.6} />
        <line x1={mast.x} y1={mast.top + 8} x2={940} y2={mast.top + 8} strokeWidth={0.8} />
        <path d={`M ${mast.x} ${mast.top} L ${mast.x} ${mast.top - 30} L 940 ${mast.top} M ${mast.x} ${mast.top - 30} L 470 ${mast.top}`} strokeWidth={0.8} />
        <rect x={478} y={mast.top + 2} width={34} height={18} />
        <rect x={mast.x - 12} y={mast.top + 8} width={24} height={14} />
      </g>

      {/* Trolley, cable and a beam on the hook, travelling along the jib. */}
      <g className="crane-trolley">
        <rect x={756} y={mast.top + 2} width={14} height={6} />
        <g className="crane-load">
          <line x1={763} y1={mast.top + 8} x2={763} y2={128} strokeWidth={0.8} />
          <path d="M 763 128 l -5 6 h 10 z" />
          <rect x={723} y={134} width={80} height={7} className="text-orange-500" stroke="currentColor" />
        </g>
      </g>
    </svg>
  );
}
