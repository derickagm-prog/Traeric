import { useRef, useState } from 'react';
import { DEFAULT_CONFIG, type InterventionLevel, type UniverseConfig } from '../../engine/types';
import { LAW_LIMITS } from '../../engine/universe';
import { SPEED_PRESETS } from '../../worker/protocol';
import { sim, useSim } from '../sim';
import { fmtAgo, fmtInt, fmtMoment, randomSeed } from './format';
import { Icon, NumField } from './ui';

const SIZES = [32, 64, 96, 128];
const RESOURCES = [
  { v: 60, label: 'Scarce' },
  { v: 150, label: 'Balanced' },
  { v: 300, label: 'Abundant' },
];
const LEVELS: Array<{ v: InterventionLevel; label: string; hint: string }> = [
  { v: 'observer', label: 'Observer', hint: 'You can only watch. This cannot be changed once the universe begins.' },
  { v: 'messages', label: 'Messages only', hint: 'You may write signals into the universe. Nothing obliges its inhabitants to heed them.' },
  { v: 'full', label: 'Full', hint: 'You may add or remove energy, organisms and cores, and change the laws. Every act is recorded.' },
];

const DEFAULT_SPEED = SPEED_PRESETS.find((p) => p.key === 'year100') ?? SPEED_PRESETS[0];

/** The origin screen: a point, a sentence, and the initial conditions. */
export function Origin() {
  const saves = useSim((s) => s.saves);
  const lastResult = useSim((s) => s.lastResult);
  const [cfg, setCfg] = useState<UniverseConfig>({ ...DEFAULT_CONFIG, seed: randomSeed() });
  const [speed, setSpeed] = useState(DEFAULT_SPEED.key);
  const file = useRef<HTMLInputElement>(null);
  const patch = (p: Partial<UniverseConfig>) => setCfg((c) => ({ ...c, ...p }));
  const nodes = cfg.size * cfg.size;
  const level = LEVELS.find((l) => l.v === cfg.interventionLevel)!;
  const mutMax = LAW_LIMITS.mutationRate[1];
  const customEnergy = !RESOURCES.some((r) => r.v === cfg.energyPerCell);
  const failed = lastResult && !lastResult.ok && Date.now() - lastResult.at < 8000 ? lastResult.message : null;

  const begin = () => {
    const preset = SPEED_PRESETS.find((p) => p.key === speed) ?? DEFAULT_SPEED;
    sim.create({ ...cfg, seed: cfg.seed.trim() || randomSeed(), primordialCount: Math.min(cfg.primordialCount, nodes) }, preset.tps);
  };

  return (
    <main className="origin">
      <section className="origin-hero">
        <div className="origin-point" aria-hidden="true" />
        <h1>Before everything, there was information.</h1>
      </section>

      <form
        className="origin-form"
        onSubmit={(e) => {
          e.preventDefault();
          begin();
        }}
      >
        <div className="origin-eyebrow">Initial conditions</div>

        <div className="o-field">
          <span className="field-label">
            Size of the universe <em>{fmtInt(nodes)} nodes</em>
          </span>
          <div className="seg" role="radiogroup" aria-label="Size of the universe">
            {SIZES.map((s) => (
              <button type="button" key={s} role="radio" aria-checked={cfg.size === s} className={cfg.size === s ? 'on' : ''} onClick={() => patch({ size: s })}>
                {s}×{s}
              </button>
            ))}
          </div>
        </div>

        <div className="o-field">
          <span className="field-label">
            Initial resources <em>{fmtInt(nodes * Math.max(1, Math.floor(cfg.energyPerCell)))} units of energy, conserved</em>
          </span>
          <div className="seg" role="radiogroup" aria-label="Initial resources">
            {RESOURCES.map((r) => (
              <button type="button" key={r.v} role="radio" aria-checked={cfg.energyPerCell === r.v} className={cfg.energyPerCell === r.v ? 'on' : ''} onClick={() => patch({ energyPerCell: r.v })}>
                {r.label}
              </button>
            ))}
          </div>
          <div className="o-slider">
            <input type="range" min={20} max={500} step={10} value={cfg.energyPerCell} onChange={(e) => patch({ energyPerCell: Number(e.target.value) })} aria-label="Energy per node" />
            <span className={customEnergy ? 'on' : ''}>{cfg.energyPerCell} per node</span>
          </div>
        </div>

        <div className="o-grid">
          <NumField label="Primordial organisms" value={cfg.primordialCount} min={1} max={Math.min(1000, nodes)} onChange={(v) => patch({ primordialCount: Math.floor(v) })} />
          <NumField label="Mutation probability" suffix="per instruction copied" value={cfg.mutationRate} min={0} max={mutMax} step={0.001} onChange={(v) => patch({ mutationRate: v })} />
        </div>

        <div className="o-grid">
          <label className="field">
            <span className="field-label">Speed of time</span>
            <select value={speed} onChange={(e) => setSpeed(e.target.value)}>
              {SPEED_PRESETS.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <div className="row seed-row">
            <label className="field grow">
              <span className="field-label">Random seed</span>
              <input type="text" value={cfg.seed} spellCheck={false} autoCapitalize="none" autoComplete="off" maxLength={64} onChange={(e) => patch({ seed: e.target.value })} />
            </label>
            <button type="button" className="btn icon-btn" onClick={() => patch({ seed: randomSeed() })} aria-label="Randomise seed" title="Randomise seed">
              <Icon name="dice" />
            </button>
          </div>
        </div>

        <div className="o-field">
          <span className="field-label">Intervention you allow yourself</span>
          <div className="seg" role="radiogroup" aria-label="Allowed intervention level">
            {LEVELS.map((l) => (
              <button type="button" key={l.v} role="radio" aria-checked={cfg.interventionLevel === l.v} className={cfg.interventionLevel === l.v ? 'on' : ''} onClick={() => patch({ interventionLevel: l.v })}>
                {l.label}
              </button>
            ))}
          </div>
          <p className="o-hint">{level.hint}</p>
        </div>

        <button type="submit" className="begin">
          Begin creation
        </button>
        <p className="o-hint center">The same seed and conditions always produce the same universe.</p>
      </form>

      <section className="origin-saved">
        {saves.length > 0 ? (
          <>
            <div className="origin-eyebrow">Universes that already exist</div>
            <ul className="saves">
              {saves.map((m) => (
                <li key={m.id} className="save">
                  <div className="save-main">
                    <strong>{m.label}</strong>
                    <span>
                      cycle {fmtInt(m.tick)} · {fmtMoment(m.tick)} · {fmtInt(m.population)} alive
                    </span>
                    <span className="dim">
                      seed “{m.seed}” · {m.size}×{m.size} · saved {fmtAgo(m.savedAt)}
                    </span>
                  </div>
                  <div className="save-actions">
                    <button className="btn" onClick={() => void sim.restore(m.id)}>
                      Continue
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </>
        ) : null}
        <input
          ref={file}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void sim.importUniverse(f);
            e.target.value = '';
          }}
        />
        <button className="btn quiet import" onClick={() => file.current?.click()}>
          Import a universe from a file
        </button>
        {failed ? <p className="err center">{failed}</p> : null}
      </section>
    </main>
  );
}
