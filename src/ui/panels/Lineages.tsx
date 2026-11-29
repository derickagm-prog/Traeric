import { Fragment, useState } from 'react';
import { OP_INFO, OP_NAMES, disassemble } from '../../engine/opcodes';
import { hex } from '../../engine/universe';
import type { SpeciesSummary } from '../../engine/types';
import { hueOf, useSim } from '../sim';
import { ACT_COLORS, ACT_LABELS, fmtCompact, fmtInt, fmtNum, fmtPct, fmtSpan, speciesColor } from './format';
import { Empty, Section, SplitBar } from './ui';

export function opKind(text: string): string {
  const op = OP_NAMES.indexOf(text.split(' ')[0]);
  return op >= 0 ? OP_INFO[op].kind : 'compute';
}

function Detail({ sp, tick }: { sp: SpeciesSummary; tick: number }) {
  const listing = disassemble(sp.genome);
  const total = sp.acts.reduce((a, b) => a + b, 0);
  return (
    <div className="lin-detail">
      <dl className="kv">
        <div>
          <dt>First appeared</dt>
          <dd>cycle {fmtInt(sp.firstTick)}</dd>
        </div>
        <div>
          <dt>Descends from</dt>
          <dd>{sp.parentSpecies ? hex(sp.parentSpecies) : 'primordial'}</dd>
        </div>
        <div>
          <dt>Born in total</dt>
          <dd>{fmtInt(sp.totalBorn)}</dd>
        </div>
        <div>
          <dt>Mean age</dt>
          <dd>{fmtSpan(sp.meanAge)}</dd>
        </div>
        <div>
          <dt>Lineage founder</dt>
          <dd>#{sp.founderId}</dd>
        </div>
        <div>
          <dt>Status</dt>
          <dd>{sp.extinctTick >= 0 && sp.count === 0 ? `extinct at cycle ${fmtInt(sp.extinctTick)}` : `alive for ${fmtSpan(tick - sp.firstTick)}`}</dd>
        </div>
      </dl>
      <div className="field-label">Behaviour of living members</div>
      {total > 0 ? (
        <ul className="legend">
          {sp.acts.map((v, k) =>
            v > 0 ? (
              <li key={k}>
                <i style={{ background: ACT_COLORS[k] }} />
                {ACT_LABELS[k]} <b>{fmtPct(v / total)}</b>
              </li>
            ) : null,
          )}
        </ul>
      ) : (
        <p className="dim small">No successful action recorded among its living members.</p>
      )}
      <div className="field-label">Genome · {sp.genome.length} instructions</div>
      <ol className="genome-chips">
        {listing.map((t, i) => (
          <li key={i} className={`op op-${opKind(t)}`} title={OP_INFO[OP_NAMES.indexOf(t.split(' ')[0])]?.desc}>
            {t}
          </li>
        ))}
      </ol>
    </div>
  );
}

export function Lineages() {
  const species = useSim((s) => s.topSpecies);
  const tick = useSim((s) => s.tick);
  const living = useSim((s) => (s.stats ? s.stats.livingSpecies : 0));
  const [open, setOpen] = useState<number | null>(null);
  return (
    <div className="panel-body">
      <Section title="Most numerous lineages" aside={`${fmtInt(species.length)} of ${fmtInt(living)} living species`}>
        {species.length === 0 ? (
          <Empty>No species to compare yet.</Empty>
        ) : (
          <table className="lin">
            <thead>
              <tr>
                <th className="l">Species</th>
                <th title="Living members">Alive</th>
                <th title="Most members alive at once">Peak</th>
                <th title="Time since this species first appeared">Age</th>
                <th title="Mean energy of living members">Energy</th>
                <th title="Genome length in instructions">Len</th>
                <th className="l" title="Share of each action among living members">Behaviour</th>
              </tr>
            </thead>
            <tbody>
              {species.map((sp) => {
                const isOpen = open === sp.id;
                return (
                  <Fragment key={sp.id}>
                    <tr className={isOpen ? 'open' : ''} onClick={() => setOpen(isOpen ? null : sp.id)} tabIndex={0} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setOpen(isOpen ? null : sp.id)} aria-expanded={isOpen}>
                      <td className="l">
                        <i className="swatch" style={{ background: speciesColor(hueOf(sp.id)) }} />
                        <code>{hex(sp.id)}</code>
                      </td>
                      <td>{fmtCompact(sp.count)}</td>
                      <td>{fmtCompact(sp.peak)}</td>
                      <td>{fmtSpan(tick - sp.firstTick)}</td>
                      <td>{fmtNum(sp.meanEnergy, 0)}</td>
                      <td>{sp.genome.length}</td>
                      <td className="l">
                        <SplitBar label="Behaviour mix" height={8} parts={sp.acts.map((v, k) => ({ label: ACT_LABELS[k], value: v, color: ACT_COLORS[k] }))} />
                      </td>
                    </tr>
                    {isOpen ? (
                      <tr className="lin-detail-row">
                        <td colSpan={7}>
                          <Detail sp={sp} tick={tick} />
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        )}
        <ul className="legend legend-foot">
          {ACT_LABELS.map((l, k) => (
            <li key={l}>
              <i style={{ background: ACT_COLORS[k] }} />
              {l}
            </li>
          ))}
        </ul>
        <p className="dim small">Tap a lineage to read its genome. Each swatch hue is derived from the species id.</p>
      </Section>
    </div>
  );
}
