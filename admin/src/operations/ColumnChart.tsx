import { useId, useState } from 'react';

interface Point {
  day: string;
  value: number;
}

interface Props {
  title: string;
  points: readonly Point[];
  format: (value: number) => string;
  /** Values are whole units of this, such as 100 paise. */
  unit?: number;
}

const WIDTH = 640;
const HEIGHT = 200;
const LEFT = 64;
const BOTTOM = 24;
const TOP = 10;

const shortDay = (day: string) =>
  new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`));

/** A round step that gives about four lines. */
function stepFor(span: number, unit: number): number {
  const rough = Math.max(span / 4, unit);
  const power = 10 ** Math.floor(Math.log10(rough));
  return [1, 2, 5, 10].map((n) => n * power).find((s) => s >= rough) ?? rough;
}

/** One series, so the title names it. The table below holds every number. */
export function ColumnChart({ title, points, format, unit = 1 }: Props) {
  const [active, setActive] = useState<number | null>(null);
  const id = useId();
  const highest = Math.max(0, ...points.map((p) => p.value));
  const lowest = Math.min(0, ...points.map((p) => p.value));
  const step = stepFor(highest - lowest, unit);
  const top = Math.max(Math.ceil(highest / step), 1) * step;
  const bottom = Math.floor(lowest / step) * step;
  const y = (value: number) => TOP + ((top - value) / (top - bottom)) * (HEIGHT - TOP - BOTTOM);
  const slot = (WIDTH - LEFT) / points.length;
  const width = Math.max(1, Math.min(24, slot - 2));
  const x = (n: number) => LEFT + slot * n + (slot - width) / 2;
  const ticks = Array.from({ length: Math.round((top - bottom) / step) + 1 }, (_, n) => bottom + n * step);
  const labelled = Math.max(1, Math.ceil(points.length / 6));
  const shown = active === null ? null : points[active];

  return (
    <figure aria-labelledby={id} className="min-w-0">
      <figcaption id={id} className="font-semibold">
        {title}
      </figcaption>
      <p aria-hidden className="h-6 text-sm text-muted">
        {shown ? `${shortDay(shown.day)}: ${format(shown.value)}` : ''}
      </p>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden className="h-auto w-full" onPointerLeave={() => setActive(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={LEFT} x2={WIDTH} y1={y(t)} y2={y(t)} className={t === 0 ? 'stroke-muted' : 'stroke-admin-line'} />
            <text x={LEFT - 8} y={y(t) + 4} textAnchor="end" className="fill-muted text-[11px]">
              {format(t)}
            </text>
          </g>
        ))}
        {points.map((p, n) => {
          const from = y(Math.max(p.value, 0));
          const height = Math.abs(y(p.value) - y(0));
          return (
            <g key={p.day} onPointerEnter={() => setActive(n)} onPointerDown={() => setActive(n)}>
              {/* Easier to point at than the column. */}
              <rect x={LEFT + slot * n} y={TOP} width={slot} height={HEIGHT - TOP - BOTTOM} className="fill-transparent" />
              <rect x={x(n)} y={from} width={width} height={height} rx={Math.min(3, width / 2, height / 2)} className={active === n ? 'fill-button' : 'fill-gold-deep'} />
              {n % labelled === 0 && (
                <text x={LEFT + slot * (n + 0.5)} y={HEIGHT - 6} textAnchor="middle" className="fill-muted text-[11px]">
                  {shortDay(p.day)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <details className="mt-2">
        <summary className="min-h-9 cursor-pointer py-1 text-sm underline">Show as a table</summary>
        <div className="relative max-h-64 overflow-y-auto">
          <table aria-label={title} className="w-full text-left text-sm">
            <thead>
              <tr>
                <th scope="col" className="py-1">Day</th>
                <th scope="col" className="py-1 text-right">{title}</th>
              </tr>
            </thead>
            <tbody>
              {points.map((p) => (
                <tr key={p.day} className="border-t border-admin-line">
                  <td className="py-1">{shortDay(p.day)}</td>
                  <td className="py-1 text-right">{format(p.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
