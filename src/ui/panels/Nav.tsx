import { useEffect, useRef, useState } from 'react';
import { cosmosApi, type ViewOptions, type ZoomLevel } from '../cosmosApi';
import { useCosmosLevel, useCosmosOptions } from './hooks';
import { Icon } from './ui';

const LEVELS: Array<{ level: ZoomLevel; label: string; long: string }> = [
  { level: 1, label: 'Universe', long: 'The whole universe' },
  { level: 2, label: 'Regions', long: 'Regions and networks' },
  { level: 3, label: 'Communities', long: 'Communities and structures' },
  { level: 4, label: 'Organisms', long: 'Individual organisms' },
];

const COLOR_BY: Array<{ key: ViewOptions['colorBy']; label: string }> = [
  { key: 'species', label: 'Species' },
  { key: 'lineage', label: 'Lineage' },
  { key: 'energy', label: 'Energy' },
];

const LAYERS: Array<{ key: 'showEnergy' | 'showSignals' | 'showPulses'; label: string; hint: string }> = [
  { key: 'showEnergy', label: 'Energy', hint: 'Free energy on nodes' },
  { key: 'showSignals', label: 'Signals', hint: 'Signals written on nodes' },
  { key: 'showPulses', label: 'Pulses', hint: 'Births, transfers, attacks, deaths' },
];

/** Zoom-level switcher and view-layer toggles, floating at the edge of the universe. */
export function Nav({ onInspect, hasSelection }: { onInspect: () => void; hasSelection: boolean }) {
  const level = useCosmosLevel();
  const options = useCosmosOptions();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [open]);

  return (
    <nav className="nav" ref={root} aria-label="Navigation">
      {open ? (
        <div className="layers-pop glass">
          <div className="field-label">Colour organisms by</div>
          <div className="seg" role="radiogroup" aria-label="Colour organisms by">
            {COLOR_BY.map((c) => (
              <button key={c.key} role="radio" aria-checked={options.colorBy === c.key} className={options.colorBy === c.key ? 'on' : ''} onClick={() => cosmosApi.setOptions({ colorBy: c.key })}>
                {c.label}
              </button>
            ))}
          </div>
          <div className="field-label">Layers</div>
          {LAYERS.map((l) => (
            <label key={l.key} className="check">
              <input type="checkbox" checked={options[l.key]} onChange={(e) => cosmosApi.setOptions({ [l.key]: e.target.checked })} />
              <span>
                {l.label}
                <small>{l.hint}</small>
              </span>
            </label>
          ))}
        </div>
      ) : null}
      <div className="nav-row">
        <div className="zoom glass" role="radiogroup" aria-label="Zoom level">
          {LEVELS.map((l) => (
            <button key={l.level} role="radio" aria-checked={level === l.level} className={level === l.level ? 'on' : ''} onClick={() => cosmosApi.setLevel(l.level)} title={`Level ${l.level}: ${l.long}`}>
              <b>{l.level}</b>
              <span>{l.label}</span>
            </button>
          ))}
          <button className={`zoom-5 ${hasSelection ? '' : 'off'}`} onClick={onInspect} disabled={!hasSelection} title={hasSelection ? 'Level 5: genome, memory and instructions of the selected organism' : 'Level 5 opens when an organism is selected'}>
            <b>5</b>
            <span>Genome</span>
          </button>
        </div>
        <button className={`btn glass layers-btn ${open ? 'on' : ''}`} onClick={() => setOpen(!open)} aria-expanded={open} title="View layers">
          <Icon name="layers" />
          <span>Layers</span>
        </button>
      </div>
    </nav>
  );
}
