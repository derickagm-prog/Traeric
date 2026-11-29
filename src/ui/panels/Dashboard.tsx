import { useSim } from '../sim';
import { HistoryCharts } from './Charts';
import { ENERGY_COLORS, ENERGY_LABELS, fmtCompact, fmtInt, fmtNum, fmtPct, fmtRate } from './format';
import { Section, SplitBar, Stat } from './ui';

/** Each block reads `stats` on its own so the 12-per-second updates stay cheap. */

const CAUSE_COLORS = ['#7d8796', '#e5566a', '#ffd58a'];

function Life() {
  const st = useSim((s) => s.stats);
  if (!st) return null;
  const t = st.totals;
  const g = st.latest;
  return (
    <Section title="Life">
      <div className="stats">
        <Stat label="Population" value={fmtInt(st.population)} sub={`peak ${fmtInt(st.popPeak)} · limit ${fmtCompact(st.maxPopulation)}`} />
        <Stat label="Born in total" value={fmtCompact(t.births)} sub={`${fmtCompact(t.mutations)} mutations`} />
        <Stat
          label="Generations alive"
          value={g && st.population > 0 ? `${fmtInt(g.minGen)}–${fmtInt(g.maxGen)}` : '–'}
          sub={g && st.population > 0 ? `mean ${fmtNum(g.meanGen, 1)}` : 'no sample yet'}
        />
        <Stat label="Ceased to exist" value={fmtCompact(t.deaths)} sub={t.deaths ? undefined : 'none yet'} />
      </div>
      <div className="causes">
        <SplitBar
          label="Causes of death"
          height={6}
          parts={[
            { label: 'Starved', value: t.starved, color: CAUSE_COLORS[0] },
            { label: 'Killed', value: t.killed, color: CAUSE_COLORS[1] },
            { label: 'Removed by creator', value: t.smitten, color: CAUSE_COLORS[2] },
          ]}
        />
        <ul className="legend">
          <li>
            <i style={{ background: CAUSE_COLORS[0] }} />
            Starved <b>{fmtCompact(t.starved)}</b>
          </li>
          <li>
            <i style={{ background: CAUSE_COLORS[1] }} />
            Killed <b>{fmtCompact(t.killed)}</b>
          </li>
          <li>
            <i style={{ background: CAUSE_COLORS[2] }} />
            Removed by creator <b>{fmtCompact(t.smitten)}</b>
          </li>
        </ul>
      </div>
    </Section>
  );
}

function Diversity() {
  const st = useSim((s) => s.stats);
  const discoveries = useSim((s) => s.discoveries.length);
  if (!st) return null;
  const g = st.latest;
  return (
    <Section title="Diversity and structure">
      <div className="stats">
        <Stat label="Living species" value={fmtInt(st.livingSpecies)} sub={g ? `Shannon index ${fmtNum(g.shannon, 2)}` : 'no sample yet'} title="Shannon index of the species distribution: 0 when everyone is the same, higher with more evenly spread species." />
        <Stat label="Communities" value={g ? fmtInt(g.communities) : '–'} sub={g ? `largest ${fmtInt(g.largestCommunity)} organisms` : 'no sample yet'} title="Groups of four or more organisms on adjacent nodes." />
        <Stat label="Discoveries" value={fmtInt(discoveries)} sub="firsts that really happened" />
        <Stat label="Creator interventions" value={fmtInt(st.totals.interventions)} sub={st.branchedAt >= 0 ? `branched at cycle ${fmtInt(st.branchedAt)}` : 'all are in the chronicle'} />
      </div>
    </Section>
  );
}

function Energy() {
  const st = useSim((s) => s.stats);
  if (!st) return null;
  const parts = [st.reservoir, st.cellEnergy, st.organismEnergy];
  const total = st.totalEnergy;
  const drift = st.totalEnergy - st.expectedEnergy;
  const conserved = Math.abs(drift) < 0.5;
  const t = st.totals;
  return (
    <Section title="Energy">
      <SplitBar label="Where the energy is" height={12} parts={parts.map((v, i) => ({ label: ENERGY_LABELS[i], value: v, color: ENERGY_COLORS[i] }))} />
      <ul className="legend legend-rows">
        {parts.map((v, i) => (
          <li key={ENERGY_LABELS[i]}>
            <i style={{ background: ENERGY_COLORS[i] }} />
            {ENERGY_LABELS[i]}
            <b>{fmtCompact(v)}</b>
            <span className="dim">{total > 0 ? fmtPct(v / total) : '–'}</span>
          </li>
        ))}
      </ul>
      <div className={`conserve ${conserved ? 'ok' : 'bad'}`}>
        <span className="conserve-mark">{conserved ? '✓' : '!'}</span>
        <div>
          <strong>{conserved ? 'Energy is conserved' : `Conservation violated by ${fmtInt(drift)}`}</strong>
          <span>
            exists {fmtInt(st.totalEnergy)} · must be {fmtInt(st.expectedEnergy)}
          </span>
        </div>
      </div>
      <div className="stats">
        <Stat label="Dissipated" value={fmtCompact(t.dissipated)} sub="paid by organisms back to the reservoir" />
        <Stat label="Creator added / removed" value={`${fmtCompact(t.creatorInjected)} / ${fmtCompact(t.creatorRemoved)}`} sub="the only way the total changes" />
      </div>
    </Section>
  );
}

function Complexity() {
  const st = useSim((s) => s.stats);
  if (!st) return null;
  const g = st.latest;
  const memShare = st.memoryCapacity > 0 ? st.memUsed / st.memoryCapacity : 0;
  return (
    <Section title="Memory and computation">
      <div className="meter-row">
        <div className="meter-label">
          <span>Memory used</span>
          <b>
            {fmtCompact(st.memUsed)} <span className="dim">of {fmtCompact(st.memoryCapacity)} instructions · {fmtPct(memShare)}</span>
          </b>
        </div>
        <div className="meter" role="img" aria-label={`Memory used: ${fmtPct(memShare)}`}>
          <span style={{ width: `${Math.min(100, memShare * 100)}%` }} />
        </div>
      </div>
      <div className="stats">
        <Stat label="Genome length" value={g ? fmtNum(g.meanLen, 1) : '–'} sub={g ? `mean · longest ${fmtInt(g.maxLen)}` : 'no sample yet'} />
        <Stat label="Instructions executed" value={fmtCompact(st.totals.instructions)} sub="since the origin" />
      </div>
    </Section>
  );
}

function Cost() {
  const st = useSim((s) => s.stats);
  const running = useSim((s) => s.running);
  if (!st) return null;
  return (
    <Section title="Cost of simulating this universe">
      <div className="stats">
        <Stat label="Host time per cycle" value={`${st.msPerTick < 10 ? fmtNum(st.msPerTick, 2) : fmtNum(st.msPerTick, 1)} ms`} sub="measured on this device" />
        <Stat label="Cycles per second" value={running ? fmtRate(st.measuredTps) : '0'} sub={running ? 'achieved right now' : 'time is paused'} />
      </div>
    </Section>
  );
}

export function Dashboard() {
  const ready = useSim((s) => s.stats !== null);
  if (!ready) return <p className="empty">Waiting for the first moment…</p>;
  return (
    <div className="panel-body">
      <Life />
      <Diversity />
      <Energy />
      <Complexity />
      <Cost />
      <HistoryCharts />
    </div>
  );
}
