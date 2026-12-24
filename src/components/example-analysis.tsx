/**
 * A real result of this app, not a mock-up: farmland near Ludhiana, India (30.93, 75.75),
 * 500 m around the point, Sentinel-2, 1 September to 30 November 2025.
 */
const NDVI: [date: string, value: number][] = [
  ['2025-09-10', 0.314],
  ['2025-09-13', 0.387],
  ['2025-09-23', 0.398],
  ['2025-09-28', 0.417],
  ['2025-09-30', 0.422],
  ['2025-10-08', 0.518],
  ['2025-10-13', 0.475],
  ['2025-10-18', 0.571],
  ['2025-10-20', 0.544],
  ['2025-10-23', 0.452],
  ['2025-10-28', 0.454],
  ['2025-11-02', 0.421],
  ['2025-11-07', 0.464],
  ['2025-11-09', 0.477],
  ['2025-11-12', 0.461],
  ['2025-11-17', 0.474],
  ['2025-11-22', 0.39],
  ['2025-11-27', 0.372],
  ['2025-11-29', 0.478],
];
const FACTS = [
  { label: 'Cloud-free images', value: String(NDVI.length) },
  { label: 'Vegetation in September', value: '71.0 ha' },
  { label: 'Vegetation in November', value: '65.6 ha' },
];

const WIDTH = 400;
const HEIGHT = 160;
const start = Date.parse('2025-09-01');
const end = Date.parse('2025-11-30');
const x = (date: string) => ((Date.parse(date) - start) / (end - start)) * WIDTH;
/** The chart runs from 0.2 to 0.6. */
const y = (value: number) => HEIGHT - ((value - 0.2) / 0.4) * HEIGHT;

export function ExampleAnalysis() {
  return (
    <figure className="rounded-lg border bg-card p-5 shadow-sm">
      <p className="text-sm font-medium">Vegetation index (NDVI), autumn 2025</p>
      <div className="mt-4 flex gap-3">
        <div className="flex flex-col justify-between text-right font-mono text-xs text-muted-foreground">
          <span>0.6</span>
          <span>0.4</span>
          <span>0.2</span>
        </div>
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          className="min-w-0 flex-1 overflow-visible"
          role="img"
          aria-label="NDVI rises from 0.31 on 10 September to 0.57 on 18 October, then falls to between 0.37 and 0.48 in November."
        >
          {[0.2, 0.4, 0.6].map((line) => (
            <line
              key={line}
              x2={WIDTH}
              y1={y(line)}
              y2={y(line)}
              className="stroke-border"
              strokeWidth="1"
            />
          ))}
          <polyline
            points={NDVI.map(
              ([date, value]) => `${x(date).toFixed(1)},${y(value).toFixed(1)}`
            ).join(' ')}
            className="fill-none stroke-primary"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          {NDVI.map(([date, value]) => (
            <circle key={date} cx={x(date)} cy={y(value)} r="3" className="fill-primary" />
          ))}
        </svg>
      </div>
      <div className="mt-2 flex justify-between pl-8 font-mono text-xs text-muted-foreground">
        <span>1 Sep</span>
        <span>30 Nov</span>
      </div>
      <dl className="mt-5 grid grid-cols-3 gap-4 border-t pt-4">
        {FACTS.map(({ label, value }) => (
          <div key={label} className="flex flex-col-reverse justify-end">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="font-mono text-lg font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      <figcaption className="mt-4 text-xs text-muted-foreground">
        A real analysis made with this app: farmland near Ludhiana, India, within 500 m of 30.93,
        75.75. Source: Copernicus Sentinel-2.
      </figcaption>
    </figure>
  );
}
