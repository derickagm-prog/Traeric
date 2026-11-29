import { memo, useMemo, useRef, useState } from 'react';
import type { Sample } from '../../engine/types';
import { useSim } from '../sim';
import { ACT_COLORS, ACT_LABELS, BIRTH_COLOR, DEATH_COLOR, ENERGY_COLORS, ENERGY_LABELS, fmtCompact, fmtInt, fmtMoment, fmtNum, fmtPct } from './format';
import { useWidth } from './hooks';
import { Empty, Section } from './ui';

/**
 * Historical charts drawn straight from the universe's own samples.
 * 'line' plots each series against one shared axis from zero;
 * 'stack' stacks absolute values; 'share' stacks them as parts of 100%.
 */

interface Series {
  label: string;
  color: string;
  values: number[];
}

interface ChartProps {
  title: string;
  mode: 'line' | 'stack' | 'share';
  ticks: number[];
  series: Series[];
  format: (v: number) => string;
  note?: string;
}

const H = 92;
const PAD_T = 6;
const PAD_B = 4;

const Chart = memo(function Chart({ title, mode, ticks, series, format, note }: ChartProps) {
  const box = useRef<HTMLDivElement>(null);
  const w = useWidth(box);
  const [hover, setHover] = useState<number | null>(null);
  const n = ticks.length;
  const last = n - 1;
  const idx = hover !== null && hover <= last ? hover : last;

  const geom = useMemo(() => {
    if (n < 2) return null;
    const t0 = ticks[0];
    const span = Math.max(1, ticks[last] - t0);
    const xs = ticks.map((t) => ((t - t0) / span) * w);
    const plotH = H - PAD_T - PAD_B;
    let max = 0;
    let stacked: number[][] = [];
    if (mode === 'line') {
      for (const s of series) for (const v of s.values) if (v > max) max = v;
    } else {
      const sums = ticks.map((_, i) => series.reduce((a, s) => a + Math.max(0, s.values[i]), 0));
      let acc = ticks.map(() => 0);
      stacked = series.map((s) => {
        acc = acc.map((a, i) => a + (mode === 'share' ? (sums[i] > 0 ? Math.max(0, s.values[i]) / sums[i] : 0) : Math.max(0, s.values[i])));
        return acc;
      });
      max = mode === 'share' ? 1 : Math.max(...sums);
    }
    if (max <= 0) max = 1;
    const y = (v: number) => PAD_T + plotH - (v / max) * plotH;
    const paths: string[] = [];
    if (mode === 'line') {
      for (const s of series) paths.push(s.values.map((v, i) => `${i ? 'L' : 'M'}${xs[i].toFixed(1)} ${y(v).toFixed(1)}`).join(''));
    } else {
      stacked.forEach((top, k) => {
        const base = k === 0 ? null : stacked[k - 1];
        let d = top.map((v, i) => `${i ? 'L' : 'M'}${xs[i].toFixed(1)} ${y(v).toFixed(1)}`).join('');
        for (let i = last; i >= 0; i--) d += `L${xs[i].toFixed(1)} ${y(base ? base[i] : 0).toFixed(1)}`;
        paths.push(`${d}Z`);
      });
    }
    return { xs, y, max, paths, stacked };
  }, [ticks, series, mode, w, n, last]);

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!geom) return;
    const r = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - r.left;
    let lo = 0;
    let hi = last;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (geom.xs[mid] < px) lo = mid;
      else hi = mid;
    }
    setHover(Math.abs(geom.xs[lo] - px) <= Math.abs(geom.xs[hi] - px) ? lo : hi);
  };

  const share = (k: number): number => {
    const sum = series.reduce((a, s) => a + Math.max(0, s.values[idx]), 0);
    return sum > 0 ? Math.max(0, series[k].values[idx]) / sum : 0;
  };

  return (
    <figure className="chart" ref={box}>
      <figcaption>
        <span className="chart-title">{title}</span>
        <span className="chart-when">{n ? (hover !== null && hover < last ? fmtMoment(ticks[idx]) : 'latest sample') : ''}</span>
      </figcaption>
      <ul className="chart-legend">
        {series.map((s, k) => (
          <li key={s.label}>
            {series.length > 1 ? <i style={{ background: s.color }} /> : null}
            {series.length > 1 ? <span className="lg-label">{s.label}</span> : null}
            <b>{n ? (mode === 'share' ? fmtPct(share(k)) : format(s.values[idx])) : '–'}</b>
          </li>
        ))}
      </ul>
      {geom ? (
        <>
          <svg
            width={w}
            height={H}
            role="img"
            aria-label={`${title} over the history of the universe`}
            onPointerMove={onMove}
            onPointerDown={onMove}
            onPointerLeave={() => setHover(null)}
          >
            <line x1="0" x2={w} y1={H - PAD_B + 0.5} y2={H - PAD_B + 0.5} className="chart-axis" />
            <line x1="0" x2={w} y1={PAD_T + 0.5} y2={PAD_T + 0.5} className="chart-grid" />
            {mode === 'line'
              ? geom.paths.map((d, k) => <path key={k} d={d} fill="none" stroke={series[k].color} strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" />)
              : geom.paths.map((d, k) => <path key={k} d={d} fill={series[k].color} stroke="var(--chart-surface)" strokeWidth="1" />)}
            {hover !== null && hover <= last ? (
              <g pointerEvents="none">
                <line x1={geom.xs[idx]} x2={geom.xs[idx]} y1={PAD_T} y2={H - PAD_B} className="chart-cross" />
                {mode === 'line'
                  ? series.map((s, k) => <circle key={k} cx={geom.xs[idx]} cy={geom.y(s.values[idx])} r="3.5" fill={s.color} stroke="var(--chart-surface)" strokeWidth="2" />)
                  : null}
              </g>
            ) : null}
          </svg>
          <div className="chart-foot">
            <span>{fmtMoment(ticks[0])}</span>
            <span>
              {note ? `${note} · ` : ''}axis 0–{mode === 'share' ? '100%' : format(geom.max)}
            </span>
            <span>{fmtMoment(ticks[last])}</span>
          </div>
        </>
      ) : (
        <div className="chart-wait" style={{ height: H + 18 }}>
          Waiting for a second sample…
        </div>
      )}
    </figure>
  );
});

const MAX_POINTS = 240;

/** Thins a long history to at most MAX_POINTS real samples (always keeping the latest). */
function thin(history: Sample[]): Sample[] {
  if (history.length <= MAX_POINTS) return history;
  const step = Math.ceil(history.length / MAX_POINTS);
  const out: Sample[] = [];
  for (let i = (history.length - 1) % step; i < history.length; i += step) out.push(history[i]);
  return out;
}

const f1 = (v: number) => fmtNum(v, 1);

export function HistoryCharts() {
  const history = useSim((s) => s.history);
  const d = useMemo(() => {
    const h = thin(history);
    return {
      n: h.length,
      every: history.length > 1 ? history[history.length - 1].tick - history[history.length - 2].tick : 0,
      ticks: h.map((s) => s.tick),
      pop: [{ label: 'Population', color: '#4b8ef0', values: h.map((s) => s.pop) }],
      species: [{ label: 'Living species', color: '#9f7be8', values: h.map((s) => s.species) }],
      len: [
        { label: 'Mean', color: '#22a9b0', values: h.map((s) => s.meanLen) },
        { label: 'Longest', color: '#7d8796', values: h.map((s) => s.maxLen) },
      ],
      energy: [
        { label: ENERGY_LABELS[0], color: ENERGY_COLORS[0], values: h.map((s) => s.eReservoir) },
        { label: ENERGY_LABELS[1], color: ENERGY_COLORS[1], values: h.map((s) => s.eCells) },
        { label: ENERGY_LABELS[2], color: ENERGY_COLORS[2], values: h.map((s) => s.eOrgs) },
      ],
      vital: [
        { label: 'Births', color: BIRTH_COLOR, values: h.map((s) => s.births) },
        { label: 'Deaths', color: DEATH_COLOR, values: h.map((s) => s.deaths) },
      ],
      acts: ACT_LABELS.map((label, k) => ({ label, color: ACT_COLORS[k], values: h.map((s) => s.acts[k] ?? 0) })),
    };
  }, [history]);

  return (
    <Section title="History" aside={history.length ? `${fmtInt(history.length)} samples` : undefined}>
      {d.n === 0 ? (
        <Empty>The universe has not been sampled yet. The first sample is taken after one digital day.</Empty>
      ) : (
        <div className="charts">
          <Chart title="Population" mode="line" ticks={d.ticks} series={d.pop} format={fmtInt} />
          <Chart title="Living species" mode="line" ticks={d.ticks} series={d.species} format={fmtInt} />
          <Chart title="Genome length (instructions)" mode="line" ticks={d.ticks} series={d.len} format={f1} />
          <Chart title="Where the energy is" mode="stack" ticks={d.ticks} series={d.energy} format={fmtCompact} />
          <Chart title="Births and deaths" mode="line" ticks={d.ticks} series={d.vital} format={fmtInt} note={d.every ? `per sample (now ${d.every} cycles)` : undefined} />
          <Chart title="What organisms do" mode="share" ticks={d.ticks} series={d.acts} format={fmtInt} note="share of actions" />
        </div>
      )}
    </Section>
  );
}
