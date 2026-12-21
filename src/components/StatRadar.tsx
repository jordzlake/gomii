import { STATS, StatBlock } from "@/lib/stats";

/** Eight-sided radar of every stat, so lopsided growth is easy to spot. */
export default function StatRadar({ stats, size = 320 }: { stats: Partial<StatBlock>; size?: number }) {
  const c = size / 2;
  const r = size / 2 - 46;
  const max = Math.max(10, ...STATS.map((s) => stats[s.key] ?? 0));
  const angle = (i: number) => -Math.PI / 2 + (i / STATS.length) * Math.PI * 2;
  const pt = (i: number, f: number) => [c + Math.cos(angle(i)) * r * f, c + Math.sin(angle(i)) * r * f] as const;
  const ring = (f: number) => STATS.map((_, i) => pt(i, f).join(",")).join(" ");
  const shape = STATS.map((s, i) => pt(i, Math.max(0.04, (stats[s.key] ?? 0) / max)).join(",")).join(" ");

  return (
    <svg className="radar" viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Stat balance">
      {[0.25, 0.5, 0.75, 1].map((f) => (
        <polygon key={f} points={ring(f)} fill="none" stroke="var(--line)" strokeWidth={f === 1 ? 1.4 : 1} />
      ))}
      {STATS.map((_, i) => {
        const [x, y] = pt(i, 1);
        return <line key={i} x1={c} y1={c} x2={x} y2={y} stroke="var(--line)" strokeWidth={1} />;
      })}
      <g className="radar-shape">
        <polygon points={shape} fill="rgba(27,163,207,0.16)" stroke="var(--easy)" strokeWidth={1.8} strokeLinejoin="round" />
        {STATS.map((s, i) => {
          const [x, y] = pt(i, Math.max(0.04, (stats[s.key] ?? 0) / max));
          return <rect key={s.key} x={x - 4} y={y - 4} width={8} height={8} fill={s.colour} stroke="#fff" strokeWidth={1.5} transform={`rotate(45 ${x} ${y})`} />;
        })}
      </g>
      {STATS.map((s, i) => {
        const [x, y] = pt(i, 1.2);
        return (
          <g key={s.key}>
            <text x={x} y={y - 3} textAnchor="middle" fill={s.colour}>
              {s.key}
            </text>
            <text x={x} y={y + 11} textAnchor="middle" fill="var(--ink-2)" style={{ fontSize: 11, fontWeight: 500 }}>
              {stats[s.key] ?? 0}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
