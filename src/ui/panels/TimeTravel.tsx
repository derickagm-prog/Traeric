import { useState } from 'react';
import { sim, useSim } from '../sim';
import type { SavedMeta } from '../storage';
import { fmtAgo, fmtInt, fmtMoment, randomSeed } from './format';
import { useNow } from './hooks';
import { blockReason } from './tools';
import { Transport, SpeedSelect, useRate, useSessionElapsed, BIG_STEP } from './TopBar';
import { Empty, Icon, Section } from './ui';

function Clock() {
  const rate = useRate();
  const session = useSessionElapsed();
  return (
    <Section title="Clock">
      <Transport large />
      <SpeedSelect />
      <p className={`rate-line ${rate.behind ? 'warn' : ''}`}>{rate.text}</p>
      <p className="dim small">
        Stepping advances exactly 1 or {BIG_STEP} cycles, paused or not. Your time in this session: <b className="num">{session}</b>
      </p>
    </Section>
  );
}

function SaveRow({ m, blocked, now }: { m: SavedMeta; blocked: string | null; now: number }) {
  const [mode, setMode] = useState<'idle' | 'branch' | 'delete' | 'restore'>('idle');
  const [seed, setSeed] = useState('');
  return (
    <li className={`save ${m.id === 'autosave' ? 'save-auto' : ''}`}>
      <div className="save-main">
        <strong>{m.label}</strong>
        <span>
          cycle {fmtInt(m.tick)} · {fmtMoment(m.tick)} · {fmtInt(m.population)} alive
        </span>
        <span className="dim">
          seed “{m.seed}” · {m.size}×{m.size} · saved {fmtAgo(m.savedAt, now)}
        </span>
      </div>
      {mode === 'idle' ? (
        <div className="save-actions">
          <button className="btn" disabled={blocked !== null} onClick={() => setMode('restore')}>
            Restore
          </button>
          <button
            className="btn"
            disabled={blocked !== null}
            onClick={() => {
              setSeed(randomSeed());
              setMode('branch');
            }}
          >
            Branch
          </button>
          <button className="btn quiet" onClick={() => setMode('delete')}>
            Delete
          </button>
        </div>
      ) : mode === 'restore' ? (
        <div className="confirm">
          <p>Return to this moment? The present is replaced; save a restore point first if you want to come back to it.</p>
          <div className="save-actions">
            <button className="btn creator-btn" onClick={() => void sim.restore(m.id)}>
              Restore cycle {fmtInt(m.tick)}
            </button>
            <button className="btn quiet" onClick={() => setMode('idle')}>
              Cancel
            </button>
          </div>
        </div>
      ) : mode === 'branch' ? (
        <div className="confirm">
          <p>An alternative universe shares this history up to cycle {fmtInt(m.tick)}; from then on chance follows a new seed.</p>
          <div className="row">
            <label className="field grow">
              <span className="field-label">New seed</span>
              <input type="text" value={seed} onChange={(e) => setSeed(e.target.value)} spellCheck={false} autoCapitalize="none" />
            </label>
            <button className="btn icon-btn" onClick={() => setSeed(randomSeed())} aria-label="Randomise seed" title="Randomise seed">
              <Icon name="dice" />
            </button>
          </div>
          <div className="save-actions">
            <button className="btn creator-btn" disabled={seed.trim() === ''} onClick={() => void sim.restore(m.id, seed.trim())}>
              Branch from here
            </button>
            <button className="btn quiet" onClick={() => setMode('idle')}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="confirm">
          <p>Delete this saved moment? It cannot be recovered.</p>
          <div className="save-actions">
            <button className="btn danger" onClick={() => void sim.deleteSave(m.id)}>
              Delete
            </button>
            <button className="btn quiet" onClick={() => setMode('idle')}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

export function TimeTravel() {
  const saves = useSim((s) => s.saves);
  const tick = useSim((s) => s.tick);
  const observerLock = useSim((s) => s.observerLock);
  const level = useSim((s) => s.interventionLevel);
  const [label, setLabel] = useState('');
  const [ending, setEnding] = useState(false);
  const [busy, setBusy] = useState(false);
  const now = useNow(15000);
  const blocked = blockReason('time', observerLock, level);

  return (
    <div className="panel-body timetravel">
      <Clock />
      <Section title="Restore points">
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            if (busy) return;
            setBusy(true);
            void sim.saveRestorePoint(label).finally(() => {
              setBusy(false);
              setLabel('');
            });
          }}
        >
          <label className="field grow">
            <span className="field-label">Label for this moment</span>
            <input type="text" value={label} placeholder={`Cycle ${fmtInt(tick)}`} maxLength={60} onChange={(e) => setLabel(e.target.value)} />
          </label>
          <button className="btn primary" type="submit" disabled={busy}>
            Save
          </button>
        </form>
        {saves.length === 0 ? (
          <Empty>No saved moment yet. The universe is also autosaved every 30 seconds and when you pause.</Empty>
        ) : (
          <ul className="saves">
            {saves.map((m) => (
              <SaveRow key={m.id} m={m} blocked={blocked} now={now} />
            ))}
          </ul>
        )}
        {blocked ? (
          <p className="blocked">
            <Icon name="lock" size={14} />
            {level === 'observer' ? 'Restoring and branching replace the present, which an observation-only universe forbids.' : 'Restoring and branching replace the present. Turn Strict Observation off to use them.'}
          </p>
        ) : null}
      </Section>

      <Section title="This universe">
        <div className="row wrap">
          <button className="btn" onClick={() => void sim.exportUniverse()}>
            Export to file
          </button>
          {!ending ? (
            <button className="btn quiet" onClick={() => setEnding(true)}>
              End this universe…
            </button>
          ) : null}
        </div>
        {ending ? (
          <div className="confirm">
            <p>Leave this universe and return to the origin? It is autosaved first, so you can continue it later.</p>
            <div className="save-actions">
              <button className="btn danger" onClick={() => void sim.endUniverse()}>
                End this universe
              </button>
              <button className="btn quiet" onClick={() => setEnding(false)}>
                Stay
              </button>
            </div>
          </div>
        ) : null}
        <p className="dim small">Everything is stored in this browser only. An exported file holds the complete state and can be imported on the origin screen.</p>
      </Section>
    </div>
  );
}
