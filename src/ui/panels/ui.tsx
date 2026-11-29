import { useState, type ReactNode } from 'react';

/** Small presentational primitives shared by the panels. */

export function Section({ title, aside, children, className }: { title: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`sec ${className ?? ''}`}>
      <header className="sec-head">
        <h3>{title}</h3>
        {aside ? <div className="sec-aside">{aside}</div> : null}
      </header>
      {children}
    </section>
  );
}

export function Stat({ label, value, sub, tone, title }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'ok' | 'warn' | 'bad'; title?: string }) {
  return (
    <div className={`stat ${tone ? `stat-${tone}` : ''}`} title={title}>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {sub !== undefined ? <div className="stat-sub">{sub}</div> : null}
    </div>
  );
}

/** A proportional bar made of labelled parts. Parts with no value take no room. */
export function SplitBar({ parts, height = 10, label }: { parts: Array<{ label: string; value: number; color: string }>; height?: number; label: string }) {
  const total = parts.reduce((a, p) => a + Math.max(0, p.value), 0);
  return (
    <div className="splitbar" style={{ height }} role="img" aria-label={label}>
      {total > 0
        ? parts.map((p) =>
            p.value > 0 ? (
              <span key={p.label} style={{ flexGrow: p.value, background: p.color }} title={`${p.label}: ${((p.value / total) * 100).toFixed(1)}%`} />
            ) : null,
          )
        : null}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}

type IconName =
  | 'play'
  | 'pause'
  | 'step'
  | 'skip'
  | 'close'
  | 'chevron'
  | 'layers'
  | 'target'
  | 'eye'
  | 'lock'
  | 'search'
  | 'panel'
  | 'dice'
  | 'follow';

const PATHS: Record<IconName, ReactNode> = {
  play: <path d="M6 4.5v11l9-5.5z" fill="currentColor" stroke="none" />,
  pause: <path d="M6 4.5h3v11H6zM11 4.5h3v11h-3z" fill="currentColor" stroke="none" />,
  step: (
    <>
      <path d="M5 4.5v11l7.5-5.5z" fill="currentColor" stroke="none" />
      <path d="M14.5 4.5v11" />
    </>
  ),
  skip: (
    <>
      <path d="M3.5 5v10l6-5zM10 5v10l6-5z" fill="currentColor" stroke="none" />
      <path d="M17 5v10" />
    </>
  ),
  close: <path d="M5 5l10 10M15 5L5 15" />,
  chevron: <path d="M7 4l6 6-6 6" />,
  layers: <path d="M10 3l7 4-7 4-7-4zM3 10.5l7 4 7-4M3 14l7 4 7-4" />,
  target: (
    <>
      <circle cx="10" cy="10" r="5.5" />
      <path d="M10 2v4M10 14v4M2 10h4M14 10h4" />
    </>
  ),
  eye: (
    <>
      <path d="M2 10s3-5.5 8-5.5S18 10 18 10s-3 5.5-8 5.5S2 10 2 10z" />
      <circle cx="10" cy="10" r="2.2" />
    </>
  ),
  lock: (
    <>
      <rect x="4.5" y="9" width="11" height="8" rx="1.5" />
      <path d="M7 9V6.5a3 3 0 016 0V9" />
    </>
  ),
  search: (
    <>
      <circle cx="9" cy="9" r="5" />
      <path d="M13 13l4 4" />
    </>
  ),
  panel: (
    <>
      <rect x="3" y="4" width="14" height="12" rx="1.5" />
      <path d="M12 4v12" />
    </>
  ),
  dice: (
    <>
      <rect x="3.5" y="3.5" width="13" height="13" rx="2.5" />
      <circle cx="7.2" cy="7.2" r="0.9" fill="currentColor" />
      <circle cx="12.8" cy="12.8" r="0.9" fill="currentColor" />
      <circle cx="10" cy="10" r="0.9" fill="currentColor" />
    </>
  ),
  follow: (
    <>
      <circle cx="10" cy="10" r="2" fill="currentColor" />
      <path d="M3 7V3h4M17 7V3h-4M3 13v4h4M17 13v4h-4" />
    </>
  ),
};

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {PATHS[name]}
    </svg>
  );
}

/** Number input that tolerates half-typed values and clamps on commit. */
export function NumField({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  disabled,
  suffix,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  disabled?: boolean;
  suffix?: string;
}) {
  const [text, setText] = useState<string | null>(null);
  const commit = (raw: string) => {
    const v = Number(raw);
    if (raw.trim() !== '' && Number.isFinite(v)) onChange(Math.max(min, Math.min(max, v)));
    setText(null);
  };
  return (
    <label className="field">
      <span className="field-label">
        {label}
        {suffix ? <em>{suffix}</em> : null}
      </span>
      <input
        type="number"
        inputMode="decimal"
        value={text ?? String(value)}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onChange={(e) => {
          setText(e.target.value);
          const v = Number(e.target.value);
          if (e.target.value.trim() !== '' && Number.isFinite(v) && v >= min && v <= max) onChange(v);
        }}
        onBlur={(e) => commit(e.target.value)}
      />
    </label>
  );
}
