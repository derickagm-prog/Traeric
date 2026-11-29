import { SPEED_PRESETS } from '../../worker/protocol';
import { sim, useSim } from '../sim';
import { ageOf, fmtHuman, fmtInt, fmtRate } from './format';
import { useNow } from './hooks';
import { Icon } from './ui';

/** Cycles advanced by the larger step button: one digital day. */
export const BIG_STEP = 24;

function Age() {
  const tick = useSim((s) => s.tick);
  const a = ageOf(tick);
  return (
    <div className="age" title="Age of the universe. One cycle is one digital hour; 24 hours a day, 365 days a year.">
      <div className="age-main" aria-label={`Age ${a.years} years ${a.days} days ${a.hours} hours`}>
        <span>
          <b>{fmtInt(a.years)}</b>
          <i>y</i>
        </span>
        <span>
          <b className="w3">{a.days}</b>
          <i>d</i>
        </span>
        <span>
          <b className="w2">{a.hours}</b>
          <i>h</i>
        </span>
      </div>
      <div className="age-sub">cycle {fmtInt(tick)}</div>
    </div>
  );
}

export function Transport({ large }: { large?: boolean }) {
  const running = useSim((s) => s.running);
  return (
    <div className={`transport ${large ? 'transport-large' : ''}`}>
      <button className="btn icon-btn primary-ghost" onClick={() => sim.setRunning(!running)} aria-label={running ? 'Pause time' : 'Resume time'} title={running ? 'Pause time' : 'Resume time'}>
        <Icon name={running ? 'pause' : 'play'} />
      </button>
      <button className="btn icon-btn step-btn" onClick={() => sim.step(1)} aria-label="Advance one cycle" title="Advance exactly one cycle">
        <Icon name="step" />
        {large ? <span>1 cycle</span> : null}
      </button>
      <button className="btn icon-btn step-btn" onClick={() => sim.step(BIG_STEP)} aria-label={`Advance ${BIG_STEP} cycles`} title={`Advance ${BIG_STEP} cycles (one digital day)`}>
        <Icon name="skip" />
        {large ? <span>1 day</span> : null}
      </button>
    </div>
  );
}

function presetKey(tps: number): string {
  const p = SPEED_PRESETS.find((x) => Math.abs(x.tps - tps) <= 1e-9 + x.tps * 1e-6);
  return p ? p.key : 'custom';
}

export function SpeedSelect() {
  const tps = useSim((s) => s.tps);
  const key = presetKey(tps);
  return (
    <label className="speed">
      <span className="sr">Speed of time</span>
      <select
        value={key}
        onChange={(e) => {
          const p = SPEED_PRESETS.find((x) => x.key === e.target.value);
          if (p) sim.setSpeed(p.tps);
        }}
      >
        {key === 'custom' ? <option value="custom">{fmtRate(tps)} cycles/s</option> : null}
        {SPEED_PRESETS.map((p) => (
          <option key={p.key} value={p.key}>
            {p.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export interface RateInfo {
  text: string;
  short: string;
  behind: boolean;
}

/** Describes, from measurements only, what the host is achieving against the target. */
export function describeRate(running: boolean, tps: number, measured: number, msPerTick: number): RateInfo {
  if (!running) return { text: 'Time is paused.', short: 'paused', behind: false };
  if (tps === 0) return { text: `${fmtRate(measured)} cycles/s — as fast as this host allows.`, short: `${fmtRate(measured)} c/s`, behind: false };
  const behind = msPerTick * tps > 1000 || (tps >= 5 && measured < tps * 0.8);
  if (behind) {
    return {
      text: `This host cannot keep up: ${fmtRate(measured)} of the ${fmtRate(tps)} cycles/s asked for.`,
      short: `${fmtRate(measured)} of ${fmtRate(tps)} c/s`,
      behind: true,
    };
  }
  if (tps < 1) {
    const every = 1 / tps;
    const span = every >= 3600 ? `${fmtRate(every / 3600)} h` : every >= 60 ? `${fmtRate(every / 60)} min` : `${fmtRate(every)} s`;
    return { text: `One cycle every ${span}.`, short: `1 per ${span}`, behind: false };
  }
  return { text: `${fmtRate(measured)} cycles/s achieved (target ${fmtRate(tps)}).`, short: `${fmtRate(measured)} c/s`, behind: false };
}

export function useRate(): RateInfo {
  const running = useSim((s) => s.running);
  const tps = useSim((s) => s.tps);
  const measured = useSim((s) => (s.stats ? s.stats.measuredTps : 0));
  const ms = useSim((s) => (s.stats ? s.stats.msPerTick : 0));
  return describeRate(running, tps, measured, ms);
}

function Rate() {
  const r = useRate();
  const running = useSim((s) => s.running);
  return (
    <div className={`rate ${r.behind ? 'rate-behind' : ''}`} title={r.text}>
      <span className="rate-label">{r.behind ? 'host can’t keep up' : running ? 'measured' : 'time'}</span>
      <span className="rate-value">{r.short}</span>
    </div>
  );
}

const sessionStart = { at: 0 };

export function useSessionElapsed(): string {
  const now = useNow();
  if (!sessionStart.at) sessionStart.at = Date.now();
  return fmtHuman(Math.max(0, now - sessionStart.at));
}

export function resetSession(): void {
  sessionStart.at = Date.now();
}

function Session() {
  const t = useSessionElapsed();
  return (
    <div className="rate session" title="Human time elapsed since this session began">
      <span className="rate-label">your time</span>
      <span className="rate-value">{t}</span>
    </div>
  );
}

export function TopBar({ drawerOpen, onToggleDrawer }: { drawerOpen: boolean; onToggleDrawer: () => void }) {
  const seed = useSim((s) => (s.config ? s.config.seed : ''));
  return (
    <header className="topbar">
      <div className="brand" title={seed ? `Universe “${seed}”` : undefined}>
        <span className="brand-dot" />
        GENESIS
      </div>
      <Transport />
      <Age />
      <div className="topbar-speed">
        <SpeedSelect />
        <Rate />
      </div>
      <Session />
      <div className="spacer" />
      <button className={`btn icon-btn drawer-toggle ${drawerOpen ? 'on' : ''}`} onClick={onToggleDrawer} aria-pressed={drawerOpen} title={drawerOpen ? 'Hide panels' : 'Show panels'} aria-label={drawerOpen ? 'Hide panels' : 'Show panels'}>
        <Icon name="panel" />
      </button>
    </header>
  );
}
