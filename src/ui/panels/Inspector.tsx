import { useEffect, useMemo, useState } from 'react';
import { OP, OP_INFO } from '../../engine/opcodes';
import { hex } from '../../engine/universe';
import type { SelectedOrganism } from '../../worker/protocol';
import { cosmosApi } from '../cosmosApi';
import { hueOf, sim, useSim } from '../sim';
import { ACT_COLORS, ACT_LABELS, ACT_VERBS, DIRS, fmtInt, fmtNum, fmtPct, fmtSpan, speciesColor } from './format';
import { blockReason } from './tools';
import { Empty, Icon, Section, SplitBar } from './ui';

const DEATH: Record<string, string> = {
  starved: 'ran out of energy',
  killed: 'killed by another organism',
  smitten: 'removed by the creator',
};

const RELATION: Record<string, string> = {
  gave: 'gave energy to',
  received: 'received energy from',
  attacked: 'attacked',
  attackedBy: 'was attacked by',
  child: 'replicated into',
};

function OrgLink({ id }: { id: number }) {
  return (
    <button className="org-link" onClick={() => sim.select(id)} title={`Inspect organism #${id}`}>
      #{id}
    </button>
  );
}

interface Row {
  addr: number;
  op: number;
  operand: number | null;
}

function listing(genome: number[]): Row[] {
  const rows: Row[] = [];
  for (let i = 0; i < genome.length; i++) {
    const op = genome[i];
    if (op === OP.LIT && i + 1 < genome.length) {
      rows.push({ addr: i, op, operand: genome[i + 1] });
      i++;
    } else rows.push({ addr: i, op, operand: null });
  }
  return rows;
}

function Genome({ o }: { o: SelectedOrganism }) {
  const disabled = useSim((s) => (s.laws ? s.laws.disabledOps : null));
  const rows = useMemo(() => listing(o.genome), [o.genome]);
  const [open, setOpen] = useState<number | null>(null);
  return (
    <Section title="Genome" aside={`${o.genome.length} instructions`}>
      <ol className="listing">
        {rows.map((r) => {
          const info = OP_INFO[r.op];
          const here = o.alive && (o.ip === r.addr || (r.operand !== null && o.ip === r.addr + 1));
          const off = disabled ? disabled.includes(r.op) : false;
          return (
            <li key={r.addr} className={`${here ? 'here' : ''} ${off ? 'off' : ''}`}>
              <button onClick={() => setOpen(open === r.addr ? null : r.addr)} title={info ? info.desc : 'Unknown instruction'} aria-expanded={open === r.addr}>
                <span className="addr">{String(r.addr).padStart(2, '0')}</span>
                <span className="ip-mark" aria-hidden="true">
                  {here ? '▶' : ''}
                </span>
                <span className={`op op-${info ? info.kind : 'compute'}`}>
                  {info ? info.name : `?${r.op}`}
                  {r.operand !== null ? <em> {r.operand}</em> : null}
                </span>
                <span className="kind">{off ? 'forbidden · runs as NOP' : info ? info.kind : ''}</span>
              </button>
              {open === r.addr && info ? <p className="op-desc">{info.desc}</p> : null}
            </li>
          );
        })}
      </ol>
      <ul className="legend legend-foot">
        {(['sense', 'action', 'control', 'compute', 'memory'] as const).map((k) => (
          <li key={k}>
            <i className={`bg-${k}`} />
            {k}
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Behaviour({ o }: { o: SelectedOrganism }) {
  const total = o.acts.reduce((a, b) => a + b, 0);
  const ranked = o.acts
    .map((v, k) => ({ v, k }))
    .filter((x) => x.v > 0)
    .sort((a, b) => b.v - a.v);
  return (
    <Section title="Behaviour" aside={`${fmtInt(total)} successful actions`}>
      {total === 0 ? (
        <Empty>No successful action so far.</Empty>
      ) : (
        <>
          <SplitBar label="Mix of actions" height={10} parts={o.acts.map((v, k) => ({ label: ACT_LABELS[k], value: v, color: ACT_COLORS[k] }))} />
          <p className="measured">Measured: {ranked.map((x) => `${fmtPct(x.v / total)} ${ACT_VERBS[x.k]}`).join(', ')}.</p>
        </>
      )}
      <dl className="kv kv3">
        {o.acts.map((v, k) => (
          <div key={k}>
            <dt>
              <i className="dot" style={{ background: ACT_COLORS[k] }} />
              {ACT_LABELS[k]}
            </dt>
            <dd>{fmtInt(v)}</dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}

function Missing({ id }: { id: number }) {
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    setWaited(false);
    const t = setTimeout(() => setWaited(true), 600);
    return () => clearTimeout(t);
  }, [id]);
  return (
    <div className="panel-body">
      {waited ? (
        <div className="notice">
          <strong>Organism #{id} cannot be inspected.</strong>
          <p>It is not among the living. The universe keeps full detail only for living organisms, and for the one you were watching at the moment it ceased to exist.</p>
          <button className="btn" onClick={() => sim.select(null)}>
            Clear selection
          </button>
        </div>
      ) : (
        <p className="empty">Looking for organism #{id}…</p>
      )}
    </div>
  );
}

export function Inspector() {
  const selectedId = useSim((s) => s.selectedId);
  const o = useSim((s) => s.selected);
  const follow = useSim((s) => s.follow);
  const tick = useSim((s) => s.tick);
  const observerLock = useSim((s) => s.observerLock);
  const level = useSim((s) => s.interventionLevel);

  if (selectedId === null) {
    return (
      <div className="panel-body">
        <Empty>No organism selected. Click one in the universe, pick an event in the chronicle, or search for “#id”.</Empty>
      </div>
    );
  }
  if (!o || o.id !== selectedId) return <Missing id={selectedId} />;

  const blocked = blockReason('smite', observerLock, level);
  const net = o.energyEaten + o.energyReceived + o.energyStolen - o.energyGiven - o.energyLost;
  const heardOther = o.signalsHeard;

  return (
    <div className="panel-body inspector">
      <div className="org-head">
        <i className="org-glyph" style={{ background: speciesColor(hueOf(o.speciesId)) }} />
        <div className="org-name">
          <h2>Organism #{o.id}</h2>
          <span>
            species <code>{hex(o.speciesId)}</code> · {fmtInt(o.speciesCount)} living member{o.speciesCount === 1 ? '' : 's'}
          </span>
        </div>
        <button className="btn icon-btn" onClick={() => sim.select(null)} aria-label="Close inspector" title="Clear selection">
          <Icon name="close" />
        </button>
      </div>

      {!o.alive ? (
        <div className="notice notice-dead">
          <strong>This organism has ceased to exist.</strong>
          <p>
            It {DEATH[o.deathCause ?? ''] ?? o.deathCause ?? 'died'}
            {o.deathTick !== undefined ? ` at cycle ${fmtInt(o.deathTick)}` : ''}. What follows is its state at that moment.
          </p>
        </div>
      ) : (
        <div className="org-actions">
          <button className={`btn ${follow ? 'on' : ''}`} onClick={() => sim.setFollow(!follow)} aria-pressed={follow}>
            <Icon name="follow" size={16} />
            {follow ? 'Following' : 'Follow'}
          </button>
          <button className="btn" onClick={() => cosmosApi.focusOn(o.x, o.y, 4)}>
            <Icon name="target" size={16} />
            Centre on it
          </button>
          <button className="btn creator-btn" disabled={blocked !== null} title={blocked ?? 'Remove this organism from the universe. The act is recorded in the chronicle.'} onClick={() => sim.intervene({ kind: 'smite', id: o.id })}>
            Eliminate
          </button>
        </div>
      )}

      <Section title="Identity">
        <dl className="kv">
          <div>
            <dt>Generation</dt>
            <dd>{fmtInt(o.generation)}</dd>
          </div>
          <div>
            <dt>Age</dt>
            <dd>
              {fmtSpan(o.age)} <span className="dim">· {fmtInt(o.age)} cycles</span>
            </dd>
          </div>
          <div>
            <dt>Born at</dt>
            <dd>cycle {fmtInt(o.birthTick)}</dd>
          </div>
          <div>
            <dt>Lineage founder</dt>
            <dd>{o.founderId === o.id ? 'itself' : <OrgLink id={o.founderId} />}</dd>
          </div>
        </dl>
      </Section>

      <Section title="State">
        <dl className="kv">
          <div>
            <dt>Energy</dt>
            <dd>{fmtInt(o.energy)}</dd>
          </div>
          <div>
            <dt>Upkeep</dt>
            <dd>
              {fmtNum(o.upkeep, 2)} <span className="dim">/ cycle</span>
            </dd>
          </div>
          <div>
            <dt>Position</dt>
            <dd>
              ({o.x}, {o.y})
            </dd>
          </div>
          <div>
            <dt>Facing</dt>
            <dd>{DIRS[o.dir] ?? o.dir}</dd>
          </div>
        </dl>
      </Section>

      <Section title="Virtual machine" aside={o.alive ? `at cycle ${fmtInt(tick)}` : 'at death'}>
        <div className="vm">
          <div className="reg">
            <span>r0</span>
            <b>{o.r0}</b>
          </div>
          <div className="reg">
            <span>r1</span>
            <b>{o.r1}</b>
          </div>
          <div className="reg">
            <span>ip</span>
            <b>{o.ip}</b>
          </div>
          {o.mem.map((m, i) => (
            <div className="reg mem" key={i}>
              <span>m{i}</span>
              <b>{m}</b>
            </div>
          ))}
        </div>
      </Section>

      <Genome o={o} />
      <Behaviour o={o} />

      <Section title="Energy ledger" aside={`net ${net >= 0 ? '+' : '−'}${fmtInt(Math.abs(net))}`}>
        <dl className="kv kv3">
          <div>
            <dt>Eaten</dt>
            <dd>{fmtInt(o.energyEaten)}</dd>
          </div>
          <div>
            <dt>Received</dt>
            <dd>{fmtInt(o.energyReceived)}</dd>
          </div>
          <div>
            <dt>Stolen</dt>
            <dd>{fmtInt(o.energyStolen)}</dd>
          </div>
          <div>
            <dt>Given</dt>
            <dd>{fmtInt(o.energyGiven)}</dd>
          </div>
          <div>
            <dt>Lost to attacks</dt>
            <dd>{fmtInt(o.energyLost)}</dd>
          </div>
          <div>
            <dt>Kills</dt>
            <dd>{fmtInt(o.kills)}</dd>
          </div>
        </dl>
      </Section>

      <Section title="Genealogy" aside={`${fmtInt(o.offspring)} offspring`}>
        <dl className="kv kv1">
          <div>
            <dt>Parent</dt>
            <dd>{o.parentId ? <OrgLink id={o.parentId} /> : 'none — it did not descend from another organism'}</dd>
          </div>
        </dl>
        {o.ancestry.length > 0 ? (
          <>
            <div className="field-label">Ancestors, nearest first</div>
            <div className="chips">
              {o.ancestry.map((id) => (
                <OrgLink key={id} id={id} />
              ))}
            </div>
            <p className="dim small">Ancestors that no longer exist cannot be inspected.</p>
          </>
        ) : null}
      </Section>

      <Section title="Relationships" aside="most recent interactions">
        {o.recent.length === 0 ? (
          <Empty>No interaction with another organism recorded.</Empty>
        ) : (
          <ul className="rel">
            {o.recent
              .slice()
              .reverse()
              .map((r, i) => (
                <li key={`${r.t}-${r.k}-${r.other}-${i}`}>
                  <span className={`rel-k rel-${r.k}`}>{RELATION[r.k] ?? r.k}</span>
                  <OrgLink id={r.other} />
                  <span className="dim">cycle {fmtInt(r.t)}</span>
                </li>
              ))}
          </ul>
        )}
      </Section>

      <Section title="Signals heard">
        <dl className="kv">
          <div>
            <dt>From other organisms</dt>
            <dd>{fmtInt(Math.max(0, heardOther))}</dd>
          </div>
          <div>
            <dt className="creator-text">From the creator</dt>
            <dd>{fmtInt(o.creatorSignalsHeard)}</dd>
          </div>
        </dl>
        <p className="dim small">Counted each time it executed SENSE_SIGNAL on a node holding a signal. Hearing is not the same as heeding.</p>
      </Section>
    </div>
  );
}
