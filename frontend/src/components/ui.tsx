import { useState, type ReactNode } from "react";

type BtnVariant = "primary" | "ghost" | "danger" | "subtle";

/** A button that is either wired to a working action or visibly disabled with the reason. */
export function Button({
  children,
  onClick,
  variant = "ghost",
  disabledReason,
  busy,
  className = "",
  title,
  small,
}: {
  children: ReactNode;
  onClick?: () => void | Promise<unknown>;
  variant?: BtnVariant;
  disabledReason?: string | null | false;
  busy?: boolean;
  className?: string;
  title?: string;
  small?: boolean;
}) {
  const disabled = !!disabledReason || busy;
  const base =
    "inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-colors select-none " +
    (small ? "px-2 py-1 text-[11px] " : "px-3 py-1.5 text-xs ");
  const styles: Record<BtnVariant, string> = {
    primary: "bg-accent text-ink-950 hover:bg-accent-soft",
    ghost: "border border-ink-600 text-slate-200 hover:border-accent/60 hover:text-accent",
    danger: "border border-red-500/50 text-red-300 hover:bg-red-500/10",
    subtle: "bg-ink-700 text-slate-200 hover:bg-ink-600",
  };
  const dis = "opacity-40 cursor-not-allowed hover:bg-transparent";
  return (
    <span title={disabledReason ? `Disabled: ${disabledReason}` : title} className="inline-flex">
      <button
        type="button"
        disabled={disabled}
        onClick={disabled ? undefined : () => void onClick?.()}
        className={`${base} ${styles[variant]} ${disabled ? dis : ""} ${className}`}
      >
        {busy && <span className="h-2.5 w-2.5 animate-spin rounded-full border border-current border-t-transparent" />}
        {children}
      </button>
    </span>
  );
}

export function Panel({
  title,
  right,
  children,
  className = "",
  bodyClass = "p-3",
}: {
  title?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClass?: string;
}) {
  return (
    <section className={`rounded-lg border border-ink-700 bg-ink-900/85 backdrop-blur ${className}`}>
      {title !== undefined && (
        <header className="flex items-center justify-between gap-2 border-b border-ink-700 px-3 py-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">{title}</h3>
          {right}
        </header>
      )}
      <div className={bodyClass}>{children}</div>
    </section>
  );
}

export function Collapsible({ title, children, defaultOpen = true }: { title: string; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-b border-ink-700 last:border-b-0">
      <button
        type="button"
        className="flex w-full items-center justify-between px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400 hover:text-slate-200"
        onClick={() => setOpen(!open)}
      >
        {title}
        <span className="font-mono text-slate-500">{open ? "−" : "+"}</span>
      </button>
      {open && <div className="space-y-2 px-3 pb-3">{children}</div>}
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <span className="text-[11px] text-slate-400">{label}</span>
        {hint && <span className="font-mono text-[10px] text-slate-500">{hint}</span>}
      </div>
      {children}
    </label>
  );
}

const inputCls =
  "w-full rounded-md border border-ink-600 bg-ink-950 px-2 py-1 font-mono text-xs text-slate-100 outline-none focus:border-accent/70";

export function NumInput({
  value,
  onChange,
  step = 1,
  min,
  max,
}: {
  value: number | null | undefined;
  onChange: (v: number) => void;
  step?: number;
  min?: number;
  max?: number;
}) {
  return (
    <input
      type="number"
      className={inputCls}
      value={value ?? ""}
      step={step}
      min={min}
      max={max}
      onChange={(e) => {
        const v = parseFloat(e.target.value);
        if (Number.isFinite(v)) onChange(v);
      }}
    />
  );
}

export function TextInput({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return <input className={inputCls} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />;
}

export function Select<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
}) {
  return (
    <select className={inputCls} value={value} onChange={(e) => onChange(e.target.value as T)}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function Toggle({ checked, onChange, label, title }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; title?: string }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300" title={title}>
      <span
        className={`relative h-4 w-7 rounded-full transition-colors ${checked ? "bg-accent" : "bg-ink-600"}`}
        onClick={() => onChange(!checked)}
      >
        <span className={`absolute top-0.5 h-3 w-3 rounded-full bg-ink-950 transition-all ${checked ? "left-3.5" : "left-0.5"}`} />
      </span>
      <span onClick={() => onChange(!checked)}>{label}</span>
    </label>
  );
}

export function Slider({
  value,
  onChange,
  min,
  max,
  step,
}: {
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step: number;
}) {
  return (
    <input
      type="range"
      className="w-full accent-cyan-400"
      value={value}
      min={min}
      max={max}
      step={step}
      onChange={(e) => onChange(parseFloat(e.target.value))}
    />
  );
}

export function Badge({ children, tone = "slate" }: { children: ReactNode; tone?: "slate" | "cyan" | "green" | "amber" | "red" | "violet" }) {
  const tones = {
    slate: "border-slate-600 text-slate-300",
    cyan: "border-cyan-500/50 text-cyan-300 bg-cyan-500/5",
    green: "border-emerald-500/50 text-emerald-300 bg-emerald-500/5",
    amber: "border-amber-500/50 text-amber-300 bg-amber-500/5",
    red: "border-red-500/50 text-red-300 bg-red-500/5",
    violet: "border-violet-500/50 text-violet-300 bg-violet-500/5",
  };
  return <span className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${tones[tone]}`}>{children}</span>;
}

/** Data provenance — shown on every data view. */
export function Provenance({ compact }: { compact?: boolean }) {
  return (
    <div className={`flex flex-wrap items-center gap-1.5 ${compact ? "" : "text-[11px]"}`}>
      <Badge tone="green">Geometry · real (OSM)</Badge>
      <Badge tone="amber">Demand &amp; behaviour · synthetic</Badge>
      <Badge tone="cyan">Metrics · simulated (SUMO)</Badge>
    </div>
  );
}

export function ErrorBox({ children }: { children: ReactNode }) {
  return <div className="rounded-md border border-red-500/40 bg-red-500/5 px-3 py-2 font-mono text-[11px] text-red-300 whitespace-pre-wrap break-words">{children}</div>;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-ink-600 px-4 py-6 text-center">
      <div className="text-sm font-medium text-slate-300">{title}</div>
      {children && <div className="max-w-md text-xs text-slate-500">{children}</div>}
    </div>
  );
}

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: string }) {
  return (
    <div className="min-w-0">
      <div className="truncate text-[10px] uppercase tracking-wider text-slate-500">{label}</div>
      <div className={`font-mono text-sm tabular-nums ${tone ?? "text-slate-100"}`}>{value}</div>
      {sub && <div className="font-mono text-[10px] text-slate-500">{sub}</div>}
    </div>
  );
}

export const inputClass = inputCls;
