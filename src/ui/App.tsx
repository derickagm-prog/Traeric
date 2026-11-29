import { useCallback, useEffect, useRef, useState } from 'react';
import { UniverseView } from './UniverseView';
import { sim, useSim } from './sim';
import { Chronicle } from './panels/Chronicle';
import { Creator } from './panels/Creator';
import { Dashboard } from './panels/Dashboard';
import { Inspector } from './panels/Inspector';
import { Lineages } from './panels/Lineages';
import { Nav } from './panels/Nav';
import { Origin } from './panels/Origin';
import { TimeTravel } from './panels/TimeTravel';
import { TopBar, resetSession } from './panels/TopBar';
import { useIsPhone } from './panels/hooks';
import { TOOL_HINT, TOOL_LABEL, tools, useTools } from './panels/tools';
import { Icon } from './panels/ui';

type Tab = 'overview' | 'chronicle' | 'lineages' | 'organism' | 'creator' | 'time';

const TABS: Array<{ key: Tab; label: string }> = [
  { key: 'overview', label: 'Overview' },
  { key: 'chronicle', label: 'Chronicle' },
  { key: 'lineages', label: 'Lineages' },
  { key: 'organism', label: 'Organism' },
  { key: 'creator', label: 'Creator' },
  { key: 'time', label: 'Time' },
];

type SheetState = 'peek' | 'half' | 'full';

/** Height of the bottom sheet when only its handle and tabs show. */
const PEEK = 76;

function sheetHeight(state: SheetState, vh: number): number {
  if (state === 'peek') return PEEK;
  if (state === 'half') return Math.round(vh * 0.5);
  return Math.round(vh - 68);
}

function Toast() {
  const result = useSim((s) => s.lastResult);
  const [shown, setShown] = useState<typeof result>(null);
  useEffect(() => {
    if (!result || Date.now() - result.at > 4000) return;
    setShown(result);
    const t = setTimeout(() => setShown(null), 4000);
    return () => clearTimeout(t);
  }, [result]);
  return (
    <div className="toast-zone" role="status" aria-live="polite">
      {shown ? (
        <div key={shown.at} className={`toast glass ${shown.ok ? 'ok' : 'bad'}`}>
          <span className="toast-mark">{shown.ok ? '✓' : '!'}</span>
          {shown.message}
        </div>
      ) : null}
    </div>
  );
}

function ArmedBanner() {
  const t = useTools();
  if (!t.armed) return null;
  return (
    <div className="armed-banner glass" role="status">
      <span className="armed-pulse" aria-hidden="true" />
      <div>
        <strong>{TOOL_LABEL[t.armed]} is armed</strong>
        <span>
          {TOOL_HINT[t.armed]}
          {t.uses > 0 ? ` Used ${t.uses}×.` : ''}
        </span>
      </div>
      <button className="btn" onClick={() => tools.disarm()}>
        Cancel
      </button>
    </div>
  );
}

function Loading() {
  const ready = useSim((s) => s.ready);
  return ready ? null : <div className="loading">The first moment is forming…</div>;
}

function Universe() {
  const phone = useIsPhone();
  const selectedId = useSim((s) => s.selectedId);
  const observerLock = useSim((s) => s.observerLock);
  const level = useSim((s) => s.interventionLevel);
  const armed = useTools().armed;
  const [tab, setTab] = useState<Tab>('overview');
  const [open, setOpen] = useState(true);
  const [sheet, setSheet] = useState<SheetState>('peek');
  const [vh, setVh] = useState(() => window.innerHeight);
  const [dragH, setDragH] = useState<number | null>(null);
  const drag = useRef<{ y: number; h: number; moved: boolean } | null>(null);
  const body = useRef<HTMLDivElement>(null);

  useEffect(() => {
    resetSession();
  }, []);

  useEffect(() => {
    const on = () => setVh(window.innerHeight);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);

  // The inspector opens when something is selected.
  const lastSelected = useRef<number | null>(null);
  useEffect(() => {
    if (selectedId !== null && selectedId !== lastSelected.current) {
      setTab('organism');
      setOpen(true);
      setSheet((s) => (s === 'peek' ? 'half' : s));
    }
    lastSelected.current = selectedId;
  }, [selectedId]);

  // A tool that needs a place gets the universe to itself on a phone.
  useEffect(() => {
    if (armed && phone) setSheet('peek');
  }, [armed, phone]);

  // Strict observation disarms whatever was armed.
  useEffect(() => {
    if (armed && !sim.canIntervene(armed)) tools.disarm();
  }, [armed, observerLock, level]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') tools.disarm();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      tools.disarm();
    };
  }, []);

  useEffect(() => {
    body.current?.scrollTo({ top: 0 });
  }, [tab]);

  const pick = useCallback((t: Tab) => {
    setTab(t);
    setOpen(true);
    setSheet((s) => (s === 'peek' ? 'half' : s));
  }, []);

  const h = dragH ?? sheetHeight(sheet, vh);
  const stageInset = phone ? Math.min(sheetHeight(sheet === 'full' ? 'half' : sheet, vh), Math.round(vh * 0.5)) : 0;

  const onHandleDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { y: e.clientY, h: sheetHeight(sheet, vh), moved: false };
  };
  const onHandleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const dy = d.y - e.clientY;
    if (Math.abs(dy) > 6) d.moved = true;
    if (d.moved) setDragH(Math.max(PEEK, Math.min(vh - 68, d.h + dy)));
  };
  const onHandleUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (!d.moved) {
      setSheet(sheet === 'peek' ? 'half' : sheet === 'half' ? 'peek' : 'half');
    } else if (dragH !== null) {
      const options: SheetState[] = ['peek', 'half', 'full'];
      let best: SheetState = 'half';
      let bestD = Infinity;
      for (const o of options) {
        const dist = Math.abs(sheetHeight(o, vh) - dragH);
        if (dist < bestD) {
          bestD = dist;
          best = o;
        }
      }
      setSheet(best);
    }
    setDragH(null);
  };

  const collapsed = phone ? sheet === 'peek' && dragH === null : !open;

  return (
    <div className={`app ${phone ? 'phone' : 'desk'} ${armed ? 'is-armed' : ''} ${collapsed ? 'drawer-closed' : ''}`} style={{ ['--sheet-h' as string]: `${stageInset}px` }}>
      <div className="stage">
        <UniverseView />
      </div>
      <Loading />
      <TopBar drawerOpen={open} onToggleDrawer={() => setOpen(!open)} />
      <div className="notices">
        <ArmedBanner />
        <Toast />
      </div>
      <Nav hasSelection={selectedId !== null} onInspect={() => pick('organism')} />
      <aside className={`drawer glass ${dragH !== null ? 'dragging' : ''}`} style={phone ? { height: h } : undefined} aria-label="Panels" hidden={!phone && !open}>
        {phone ? (
          <div
            className="sheet-handle"
            onPointerDown={onHandleDown}
            onPointerMove={onHandleMove}
            onPointerUp={onHandleUp}
            onPointerCancel={onHandleUp}
            role="button"
            tabIndex={0}
            aria-label={sheet === 'peek' ? 'Expand panels' : 'Collapse panels'}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setSheet(sheet === 'peek' ? 'half' : sheet === 'half' ? 'full' : 'peek')}
          >
            <span />
          </div>
        ) : null}
        <div className="tabs" role="tablist">
          {TABS.map((t) => (
            <button key={t.key} role="tab" aria-selected={tab === t.key} className={`${tab === t.key ? 'on' : ''} ${t.key === 'creator' ? 'tab-creator' : ''}`} onClick={() => pick(t.key)}>
              {t.label}
              {t.key === 'organism' && selectedId !== null ? <i className="tab-dot" /> : null}
              {t.key === 'creator' && armed ? <i className="tab-dot gold" /> : null}
            </button>
          ))}
          {!phone ? (
            <button className="tab-close" onClick={() => setOpen(false)} aria-label="Hide panels" title="Hide panels">
              <Icon name="chevron" size={16} />
            </button>
          ) : null}
        </div>
        <div className="drawer-body" ref={body} role="tabpanel" hidden={collapsed}>
          {tab === 'overview' ? <Dashboard /> : null}
          {tab === 'chronicle' ? <Chronicle /> : null}
          {tab === 'lineages' ? <Lineages /> : null}
          {tab === 'organism' ? <Inspector /> : null}
          {tab === 'creator' ? <Creator /> : null}
          {tab === 'time' ? <TimeTravel /> : null}
        </div>
      </aside>
    </div>
  );
}

export function App() {
  const phase = useSim((s) => s.phase);
  return phase === 'genesis' ? <Origin /> : <Universe />;
}
