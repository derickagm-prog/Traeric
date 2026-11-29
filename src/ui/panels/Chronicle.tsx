import { useMemo, useState } from 'react';
import { hex } from '../../engine/universe';
import type { UEvent } from '../../engine/types';
import { sim, useSim } from '../sim';
import { fmtInt, fmtMoment } from './format';
import { Empty, Icon } from './ui';

const KIND_LABEL: Record<string, string> = {
  origin: 'Origin',
  discovery: 'Discovery',
  species: 'Lineage',
  extinction: 'Extinction',
  milestone: 'Milestone',
  collapse: 'Collapse',
  intervention: 'Intervention',
};

const PAGE = 120;

function matches(q: string, ...fields: Array<string | number | undefined>): boolean {
  if (!q) return true;
  for (const f of fields) if (f !== undefined && String(f).toLowerCase().includes(q)) return true;
  return false;
}

function EventItem({ e }: { e: UEvent }) {
  const creator = e.source === 'creator';
  const body = (
    <>
      <div className="ev-top">
        <span className={`tag tag-${e.kind}`}>{KIND_LABEL[e.kind] ?? e.kind}</span>
        {creator ? <span className="tag tag-creator">Creator</span> : null}
        <span className="ev-when" title={`Cycle ${fmtInt(e.tick)}`}>
          {fmtMoment(e.tick)}
        </span>
      </div>
      <div className="ev-title">{e.title}</div>
      <div className="ev-detail">{e.detail}</div>
      <div className="ev-meta">
        cycle {fmtInt(e.tick)}
        {e.speciesId !== undefined ? ` · species ${hex(e.speciesId)}` : ''}
        {e.organismId !== undefined ? <span className="ev-org"> · inspect #{e.organismId} →</span> : null}
      </div>
    </>
  );
  const cls = `ev ev-${e.kind} ${creator ? 'ev-creator' : ''}`;
  return e.organismId !== undefined ? (
    <li>
      <button className={`${cls} ev-click`} onClick={() => sim.select(e.organismId!)}>
        {body}
      </button>
    </li>
  ) : (
    <li>
      <div className={cls}>{body}</div>
    </li>
  );
}

export function Chronicle() {
  const events = useSim((s) => s.events);
  const discoveries = useSim((s) => s.discoveries);
  const [view, setView] = useState<'events' | 'discoveries'>('events');
  const [source, setSource] = useState<'all' | 'universe' | 'creator'>('all');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const q = query.trim().toLowerCase();
  const jump = /^#?\d{1,9}$/.test(q) ? Number(q.replace('#', '')) : null;

  const shownEvents = useMemo(() => {
    const out: UEvent[] = [];
    for (let i = events.length - 1; i >= 0; i--) {
      const e = events[i];
      if (source !== 'all' && e.source !== source) continue;
      if (!matches(q, e.title, e.detail, KIND_LABEL[e.kind], e.source, e.organismId !== undefined ? `#${e.organismId}` : undefined, e.speciesId !== undefined ? hex(e.speciesId) : undefined)) continue;
      out.push(e);
    }
    return out;
  }, [events, q, source]);

  const shownDisc = useMemo(
    () =>
      discoveries
        .filter((d) => matches(q, d.title, d.detail, `#${d.organismId}`, hex(d.speciesId)))
        .slice()
        .sort((a, b) => b.tick - a.tick),
    [discoveries, q],
  );

  return (
    <div className="panel-body chronicle">
      <div className="search">
        <Icon name="search" size={16} />
        <input
          type="search"
          placeholder="Search events and discoveries, or #id"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setLimit(PAGE);
          }}
          aria-label="Search the chronicle"
        />
      </div>
      {jump !== null ? (
        <button className="btn jump" onClick={() => sim.select(jump)}>
          Inspect organism #{jump} →
        </button>
      ) : null}
      <div className="row-between">
        <div className="seg" role="tablist">
          <button role="tab" aria-selected={view === 'events'} className={view === 'events' ? 'on' : ''} onClick={() => setView('events')}>
            Events <em>{fmtInt(q || source !== 'all' ? shownEvents.length : events.length)}</em>
          </button>
          <button role="tab" aria-selected={view === 'discoveries'} className={view === 'discoveries' ? 'on' : ''} onClick={() => setView('discoveries')}>
            Discoveries <em>{fmtInt(q ? shownDisc.length : discoveries.length)}</em>
          </button>
        </div>
        {view === 'events' ? (
          <select className="mini-select" value={source} onChange={(e) => setSource(e.target.value as typeof source)} aria-label="Filter by who caused the event">
            <option value="all">Everything</option>
            <option value="universe">The universe</option>
            <option value="creator">The creator</option>
          </select>
        ) : null}
      </div>

      {view === 'events' ? (
        shownEvents.length === 0 ? (
          <Empty>{events.length === 0 ? 'Nothing has happened yet.' : 'No event matches.'}</Empty>
        ) : (
          <>
            <ol className="ev-list">
              {shownEvents.slice(0, limit).map((e) => (
                <EventItem key={e.seq} e={e} />
              ))}
            </ol>
            {shownEvents.length > limit ? (
              <button className="btn wide" onClick={() => setLimit(limit + PAGE)}>
                Show older events ({fmtInt(shownEvents.length - limit)} more)
              </button>
            ) : null}
          </>
        )
      ) : shownDisc.length === 0 ? (
        <Empty>{discoveries.length === 0 ? 'No discovery yet. Discoveries are recorded the first time something really happens — nothing is scripted.' : 'No discovery matches.'}</Empty>
      ) : (
        <ol className="ev-list">
          {shownDisc.map((d) => (
            <li key={d.key}>
              <button className="ev ev-discovery ev-click" onClick={() => sim.select(d.organismId)}>
                <div className="ev-top">
                  <span className="tag tag-discovery">First</span>
                  <span className="ev-when">{fmtMoment(d.tick)}</span>
                </div>
                <div className="ev-title">{d.title}</div>
                <div className="ev-detail">{d.detail}</div>
                <div className="ev-meta">
                  cycle {fmtInt(d.tick)} · species {hex(d.speciesId)}
                  <span className="ev-org"> · inspect #{d.organismId} →</span>
                </div>
              </button>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
