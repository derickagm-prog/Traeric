import { useState } from 'react';
import { OP_INFO } from '../../engine/opcodes';
import { LAW_LIMITS } from '../../engine/universe';
import type { Laws } from '../../engine/types';
import type { Intervention } from '../../worker/protocol';
import { sim, useSim } from '../sim';
import { fmtInt, fmtLoose } from './format';
import { PRIMORDIAL_TEXT, TOOL_HINT, TOOL_LABEL, blockReason, parseGenome, tools, useTools, type ToolKind } from './tools';
import { Icon, NumField, Section } from './ui';

const LAW_DESC: Record<string, string> = {
  fluxFraction: 'Fraction of the reservoir that condenses onto nodes each cycle.',
  packetSize: 'Energy delivered per condensation packet.',
  cellCap: 'A node stops receiving flux above this energy.',
  energyCap: 'Most energy an organism can hold.',
  eatMax: 'Most energy absorbed by one EAT.',
  upkeepBase: 'Base cost of existing, per cycle.',
  upkeepLenDiv: 'Upkeep grows by genome length divided by this.',
  senescence: 'Cycles of age per extra unit of upkeep. 0 disables ageing.',
  computePerEnergy: 'Non-action instructions executed per unit of energy.',
  stepBudget: 'Most instructions an organism can run in one cycle.',
  moveCost: 'Energy cost of MOVE.',
  emitCost: 'Energy cost of EMIT.',
  shareCost: 'Energy cost of SHARE.',
  shareFraction: 'Fraction of own energy given by SHARE.',
  attackCost: 'Energy cost of ATTACK.',
  attackSteal: 'Energy taken from the victim by ATTACK.',
  attackEfficiency: 'Fraction of stolen energy the attacker keeps; the rest dissipates.',
  replBase: 'Base energy cost of REPLICATE.',
  replPerInstr: 'Extra REPLICATE cost per genome instruction.',
  endowFraction: 'Fraction of the parent’s remaining energy given to the child.',
  minEndow: 'Least energy a child must receive.',
  failCost: 'Cost of an action that fails.',
  mutationRate: 'Per-instruction copy error probability.',
  signalTTL: 'Cycles a signal written by an organism persists.',
  minGenome: 'Shortest genome allowed.',
  maxGenome: 'Longest genome allowed.',
};

function Blocked({ reason }: { reason: string | null }) {
  return reason ? (
    <p className="blocked">
      <Icon name="lock" size={14} />
      {reason}
    </p>
  ) : null;
}

function ArmButton({ kind, disabled, label }: { kind: ToolKind; disabled: boolean; label?: string }) {
  const armed = useTools().armed === kind;
  return (
    <button className={`btn arm ${armed ? 'armed' : ''}`} disabled={disabled} onClick={() => (armed ? tools.disarm() : tools.arm(kind))} aria-pressed={armed}>
      <Icon name="target" size={16} />
      {armed ? 'Armed — cancel' : (label ?? 'Arm, then click the universe')}
    </button>
  );
}

function Tool({ title, desc, children, kind }: { title: string; desc: string; children: React.ReactNode; kind?: ToolKind }) {
  const armed = useTools().armed;
  return (
    <div className={`tool ${kind && armed === kind ? 'tool-armed' : ''}`}>
      <div className="tool-head">
        <h4>{title}</h4>
        <p>{desc}</p>
      </div>
      {children}
      {kind && armed === kind ? <p className="armed-hint">{TOOL_HINT[kind]} It stays armed until you cancel (Esc).</p> : null}
    </div>
  );
}

function LawEditor({ laws, blocked }: { laws: Laws; blocked: string | null }) {
  const keys = Object.keys(LAW_LIMITS);
  const [key, setKey] = useState(keys[0]);
  const current = (laws as unknown as Record<string, number>)[key];
  const [min, max] = LAW_LIMITS[key];
  const [text, setText] = useState('');
  const v = Number(text);
  const valid = text.trim() !== '' && Number.isFinite(v) && v >= min && v <= max;
  const span = max - min;
  return (
    <Tool title="Change a universal law" desc="Laws apply to every organism without exception. Each change is recorded in the chronicle.">
      <label className="field">
        <span className="field-label">Law</span>
        <select
          value={key}
          onChange={(e) => {
            setKey(e.target.value);
            setText('');
          }}
        >
          {keys.map((k) => (
            <option key={k} value={k}>
              {k}
            </option>
          ))}
        </select>
      </label>
      <p className="law-desc">{LAW_DESC[key] ?? ''}</p>
      <div className="law-now">
        <span>
          current <b>{fmtLoose(current)}</b>
        </span>
        <span>
          allowed {fmtLoose(min)} – {fmtLoose(max)}
        </span>
      </div>
      <div className="row">
        <label className="field grow">
          <span className="field-label">New value</span>
          <input type="number" inputMode="decimal" min={min} max={max} step={span <= 1 ? 0.01 : 1} value={text} placeholder={fmtLoose(current)} disabled={blocked !== null} onChange={(e) => setText(e.target.value)} />
        </label>
        <button
          className="btn creator-btn"
          disabled={blocked !== null || !valid || v === current}
          onClick={() => {
            sim.intervene({ kind: 'law', key, value: v });
            setText('');
          }}
        >
          Enact
        </button>
      </div>
      {text.trim() !== '' && !valid ? <p className="err">Must be between {fmtLoose(min)} and {fmtLoose(max)}.</p> : null}
    </Tool>
  );
}

function Capabilities({ laws, blocked }: { laws: Laws; blocked: string | null }) {
  const off = laws.disabledOps;
  return (
    <Tool title="Permit or forbid a capability" desc="A forbidden instruction stays in genomes but executes as NOP for every organism.">
      <div className="caps">
        {OP_INFO.map((info, op) => {
          const forbidden = off.includes(op);
          return (
            <button
              key={info.name}
              className={`cap op-${info.kind} ${forbidden ? 'forbidden' : ''}`}
              disabled={blocked !== null}
              aria-pressed={!forbidden}
              title={`${info.desc} ${forbidden ? 'Forbidden — click to permit.' : 'Permitted — click to forbid.'}`}
              onClick={() => sim.intervene({ kind: 'op', op, enabled: forbidden })}
            >
              {info.name}
            </button>
          );
        })}
      </div>
      <p className="dim small">{off.length === 0 ? 'Every instruction is permitted.' : `${off.length} forbidden: ${off.map((o) => OP_INFO[o]?.name ?? o).join(', ')}.`}</p>
    </Tool>
  );
}

export function Creator() {
  const observerLock = useSim((s) => s.observerLock);
  const level = useSim((s) => s.interventionLevel);
  const laws = useSim((s) => s.laws);
  const selectedId = useSim((s) => s.selectedId);
  const selectedAlive = useSim((s) => (s.selected ? s.selected.alive && s.selected.id === s.selectedId : false));
  const interventions = useSim((s) => (s.stats ? s.stats.totals.interventions : 0));
  const size = useSim((s) => s.size);
  const t = useTools();
  const [everywhere, setEverywhere] = useState(false);

  const why = (kind: Intervention['kind']) => blockReason(kind, observerLock, level);
  const any = why('inject');
  const msg = why('message');
  const genome = parseGenome(t.spawnGenome);
  const maxR = Math.max(1, Math.floor(size / 2));
  const fixed = level === 'observer';

  return (
    <div className="panel-body creator">
      <div className={`observe ${observerLock ? 'on' : ''}`}>
        <label className="switch">
          <input type="checkbox" checked={observerLock} disabled={fixed} onChange={(e) => sim.setObserverLock(e.target.checked)} />
          <span className="switch-track" aria-hidden="true" />
          <span className="switch-text">
            <strong>Strict Observation</strong>
            <small>
              {fixed
                ? 'Fixed at creation: this universe can only ever be watched.'
                : observerLock
                  ? 'On. Every intervention is refused; you can only watch.'
                  : 'Off. You may intervene; every act is recorded in the chronicle.'}
            </small>
          </span>
        </label>
        <div className="observe-meta">
          <span>
            permitted at creation: <b>{level === 'full' ? 'full intervention' : level === 'messages' ? 'messages only' : 'observation only'}</b>
          </span>
          <span>
            interventions so far: <b>{fmtInt(interventions)}</b>
          </span>
        </div>
      </div>

      <Section title="Energy">
        <Tool kind="inject" title={TOOL_LABEL.inject} desc="Adds energy from outside the universe, spread evenly over an area. The only way the total can rise.">
          <div className="row">
            <NumField label="Amount" value={t.injectAmount} min={1} max={10000000} step={100} disabled={any !== null} onChange={(v) => tools.set({ injectAmount: Math.floor(v) })} />
            <NumField label="Radius" suffix="nodes" value={t.injectRadius} min={0} max={maxR} disabled={any !== null} onChange={(v) => tools.set({ injectRadius: Math.floor(v) })} />
          </div>
          <ArmButton kind="inject" disabled={any !== null} />
          <Blocked reason={any} />
        </Tool>
        <Tool kind="drain" title={TOOL_LABEL.drain} desc="Takes all free energy on the nodes of an area out of the universe. Organisms keep theirs.">
          <div className="row">
            <NumField label="Radius" suffix="nodes" value={t.drainRadius} min={0} max={maxR} disabled={any !== null} onChange={(v) => tools.set({ drainRadius: Math.floor(v) })} />
          </div>
          <ArmButton kind="drain" disabled={any !== null} />
          <Blocked reason={any} />
        </Tool>
      </Section>

      <Section title="Life">
        <Tool kind="spawn" title={TOOL_LABEL.spawn} desc="Places a new organism on a free node. Its starting energy comes from outside the universe.">
          <div className="row">
            <NumField label="Starting energy" value={t.spawnEnergy} min={1} max={laws ? laws.energyCap : 2000} step={10} disabled={any !== null} onChange={(v) => tools.set({ spawnEnergy: Math.floor(v) })} />
          </div>
          <details className="genome-edit">
            <summary>
              Genome: {t.spawnGenome.trim() === PRIMORDIAL_TEXT ? 'primordial replicator' : 'custom'} · {genome.genome.length} instructions
            </summary>
            <textarea
              rows={7}
              spellCheck={false}
              autoCapitalize="characters"
              value={t.spawnGenome}
              disabled={any !== null}
              onChange={(e) => tools.set({ spawnGenome: e.target.value })}
              aria-label="Genome as a list of instruction names"
            />
            <p className="dim small">One instruction name per line or separated by spaces. A number is a raw genome slot (0–26), e.g. the operand after LIT. The names are listed under capabilities below.</p>
            <button className="btn" disabled={t.spawnGenome.trim() === PRIMORDIAL_TEXT} onClick={() => tools.set({ spawnGenome: PRIMORDIAL_TEXT })}>
              Reset to primordial
            </button>
          </details>
          {genome.error ? <p className="err">{genome.error}</p> : null}
          {!genome.error && laws && (genome.genome.length < laws.minGenome || genome.genome.length > laws.maxGenome) ? (
            <p className="err">
              The laws require {laws.minGenome}–{laws.maxGenome} instructions.
            </p>
          ) : null}
          <ArmButton kind="spawn" disabled={any !== null || genome.error !== null} />
          <Blocked reason={any} />
        </Tool>
        <Tool title="Eliminate the selected organism" desc="Removes it from the universe. Its energy stays on its node.">
          <button className="btn creator-btn wide" disabled={any !== null || selectedId === null || !selectedAlive} onClick={() => selectedId !== null && sim.intervene({ kind: 'smite', id: selectedId })}>
            {selectedId !== null && selectedAlive ? `Eliminate organism #${selectedId}` : 'Select a living organism first'}
          </button>
          <Blocked reason={any} />
        </Tool>
      </Section>

      <Section title="Communication">
        <Tool kind="message" title={TOOL_LABEL.message} desc="Writes a signal on nodes. Organisms perceive it only if their genome happens to sense signals; nothing obliges them to respond.">
          <div className="row">
            <NumField label="Signal value" suffix="1–255" value={t.messageValue} min={1} max={255} disabled={msg !== null} onChange={(v) => tools.set({ messageValue: Math.floor(v) })} />
            {!everywhere ? <NumField label="Radius" suffix="nodes" value={t.messageRadius} min={0} max={maxR} disabled={msg !== null} onChange={(v) => tools.set({ messageRadius: Math.floor(v) })} /> : null}
          </div>
          <label className="check">
            <input
              type="checkbox"
              checked={everywhere}
              disabled={msg !== null}
              onChange={(e) => {
                setEverywhere(e.target.checked);
                if (e.target.checked && t.armed === 'message') tools.disarm();
              }}
            />
            <span>Everywhere — write it on every node at once</span>
          </label>
          {everywhere ? (
            <button className="btn creator-btn wide" disabled={msg !== null} onClick={() => sim.intervene({ kind: 'message', value: t.messageValue, x: 0, y: 0, radius: -1 })}>
              Send signal {t.messageValue} to the whole universe
            </button>
          ) : (
            <ArmButton kind="message" disabled={msg !== null} />
          )}
          <Blocked reason={msg} />
        </Tool>
      </Section>

      <Section title="Structure">
        <Tool kind={t.armed === 'removeSource' ? 'removeSource' : 'addSource'} title="Processing cores" desc="Free energy condenses around processing cores. Adding one creates a fertile region; removing one lets a region fade.">
          <div className="row">
            <ArmButton kind="addSource" disabled={any !== null} label="Create a core" />
            <ArmButton kind="removeSource" disabled={any !== null} label="Remove a core" />
          </div>
          <Blocked reason={any} />
        </Tool>
      </Section>

      {laws ? (
        <Section title="Laws">
          <LawEditor laws={laws} blocked={any} />
          <Capabilities laws={laws} blocked={any} />
          <Blocked reason={any} />
        </Section>
      ) : null}
    </div>
  );
}
