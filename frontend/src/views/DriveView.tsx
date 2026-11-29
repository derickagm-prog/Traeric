// 6. FLOW Drive — device emulator. Shows exactly what the selected simulated vehicle would
// receive from /api/live/device/{r}/{vid}, degraded by the chosen faults. Simulation only.
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api";
import type { DeviceView, Reality } from "../api";
import { Badge, Field, Panel, Slider, Toggle } from "../components/ui";
import { liveBus } from "../lib/live";
import { decodeEntities, fmt } from "../lib/format";
import { useApp } from "../store";

const LED: Record<string, string> = { off: "#1e293b", blue: "#3b82f6", amber: "#f59e0b", green: "#22c55e" };

function LaneDiagram({ n, current, recommended }: { n: number; current: number | null; recommended: number | null }) {
  const lanes = Array.from({ length: Math.max(1, n) }, (_, i) => n - 1 - i); // drawn left → right; 0 = rightmost lane
  return (
    <div className="flex h-24 justify-center rounded-md bg-gradient-to-b from-[#0b0f15] to-[#111722] px-3">
      <div className="flex h-full border-x-2 border-slate-400/70 bg-[#151b26]">
        {lanes.map((l, i) => (
          <div
            key={l}
            className={`relative flex h-full w-12 flex-col items-center justify-end pb-3 ${i > 0 ? "border-l-2 border-dashed border-slate-500/50" : ""} ${recommended === l ? "bg-sky-500/20" : ""}`}
          >
            {recommended === l && recommended !== current && <div className="absolute top-1 animate-bounce text-sm text-sky-300">▲</div>}
            {current === l && <div className="h-8 w-5 rounded-[6px] bg-slate-100 shadow-[0_0_12px_rgba(255,255,255,0.45)]" />}
            <div className="absolute bottom-0.5 font-mono text-[8px] text-slate-600">{l}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Device({ v, alertPulse }: { v: DeviceView; alertPulse: string | null }) {
  const d = v.display;
  const led = LED[v.alert.led] ?? LED.off;
  const n = d.n_lanes ?? 1;
  const conn = d.connection;
  return (
    <div className={`relative mx-auto w-[400px] rounded-[34px] border border-slate-700 bg-gradient-to-b from-[#1b2230] to-[#0b0f16] p-3 shadow-[0_30px_80px_-20px_rgba(34,211,238,0.25)] ${alertPulse === "short" ? "haptic-short" : alertPulse === "soft" ? "haptic-soft" : ""}`}>
      <div className="mb-2 flex items-center justify-between px-3">
        <span className="font-mono text-[9px] tracking-[0.3em] text-slate-500">FLOW DRIVE</span>
        <span className="h-2.5 w-2.5 rounded-full transition-colors" style={{ background: led, boxShadow: v.alert.led !== "off" ? `0 0 12px ${led}` : "none" }} title={`LED: ${v.alert.led}`} />
      </div>
      <div className="rounded-[24px] border border-black bg-[#05070a] p-4">
        <div className="flex items-center justify-between text-[10px]">
          <span className={`flex items-center gap-1 font-mono ${conn === "online" ? "text-emerald-400" : conn === "degraded" ? "text-amber-400" : "text-red-400"}`}>
            <span className="h-1.5 w-1.5 rounded-full bg-current" /> {conn}
          </span>
          <span className="truncate pl-2 text-slate-500">→ {decodeEntities(d.destination) || "—"}</span>
        </div>
        <div className="mt-3 grid grid-cols-[1fr_auto] gap-4">
          <div>
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-5xl font-semibold tabular-nums text-white">{fmt(d.speed_mph, 0)}</span>
              <span className="text-xs text-slate-500">mph</span>
            </div>
            <div className="mt-1 flex items-center gap-2 text-[11px]">
              <span className="rounded border border-slate-600 px-1 font-mono text-slate-300">limit {d.limit_mph ?? "—"}</span>
              {d.suggested_speed_mph !== null && d.suggested_speed_mph !== undefined ? (
                <span className="rounded bg-amber-500/15 px-1.5 font-mono text-amber-300">suggest ≈ {d.suggested_speed_mph}</span>
              ) : (
                <span className="text-slate-600">no speed advice</span>
              )}
            </div>
          </div>
          <div className="text-right">
            <div className="text-[10px] uppercase tracking-wider text-slate-500">exit in</div>
            <div className="font-mono text-2xl tabular-nums text-slate-100">{d.distance_to_exit_mi !== null ? d.distance_to_exit_mi.toFixed(1) : "—"}</div>
            <div className="text-[10px] text-slate-500">mi</div>
          </div>
        </div>
        <div className="mt-3">
          <LaneDiagram n={n} current={d.current_lane} recommended={d.recommended_lane} />
          <div className="mt-1 flex justify-between text-[9px] text-slate-600">
            <span>lane {d.current_lane ?? "unknown"} of {n}</span>
            <span>{d.recommended_lane !== null ? `recommended lane ${d.recommended_lane}` : "no lane advice"}</span>
          </div>
        </div>
        <div className="mt-3 min-h-[56px] rounded-xl border border-ink-700 bg-ink-900/70 px-3 py-2">
          {v.abstained ? (
            <>
              <div className="text-[13px] font-medium text-slate-300">No specific instruction — insufficient information</div>
              <div className="mt-0.5 text-[11px] text-slate-500">{v.abstain_reason || "The device abstained."}</div>
            </>
          ) : !v.instruction ? (
            <>
              <div className="text-[13px] font-medium text-slate-300">No advice right now</div>
              <div className="mt-0.5 text-[11px] text-slate-500">No active recommendation for this vehicle — drive normally.</div>
            </>
          ) : (
            <>
              <div className="text-[13px] font-medium leading-snug text-white">{v.alert.text}</div>
              {v.alert.voice && <div className="mt-1 text-[11px] text-sky-300">🔈 “{v.alert.voice}”</div>}
            </>
          )}
        </div>
        <div className="mt-3 flex items-center gap-2 text-[10px] text-slate-500">
          <span>confidence</span>
          <div className="h-1 flex-1 rounded bg-ink-700">
            <div className="h-1 rounded bg-accent" style={{ width: `${(d.confidence ?? 0) * 100}%` }} />
          </div>
          <span className="font-mono">{d.confidence !== null ? d.confidence.toFixed(2) : "—"}</span>
          <span className="ml-2">haptic</span>
          <span className={`font-mono ${v.alert.haptic !== "none" ? "text-violet-300" : ""}`}>{v.alert.haptic}</span>
        </div>
      </div>
      <div className="mt-2 text-center text-[9px] text-slate-600">{v.note ?? "Simulation only. FLOW never controls steering, throttle or brakes."}</div>
    </div>
  );
}

export function DriveView() {
  const sel = useApp((s) => s.selection);
  const setSel = useApp((s) => s.setSelection);
  const status = useApp((s) => s.status);
  useApp((s) => s.frameSeq);
  const realities = (Object.keys(status?.realities ?? {}) as Reality[]).sort();
  const [reality, setReality] = useState<Reality>(sel?.reality ?? "B");
  const [faults, setFaults] = useState({ gps_error_m: 0, latency_s: 0, camera_blocked: false, connection_lost: false });
  const [view, setView] = useState<DeviceView | null>(null);
  const [err, setErr] = useState<{ code: number | null; text: string } | null>(null);
  const [pulse, setPulse] = useState<string | null>(null);
  const lastAlert = useRef<string>("");
  const vid = sel?.vid ?? null;

  useEffect(() => {
    if (sel && sel.reality !== reality) setReality(sel.reality);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel?.reality]);

  useEffect(() => {
    setView(null);
    setErr(null);
    lastAlert.current = "";
    if (!vid) return;
    let stop = false;
    let timer: number | undefined;
    const tick = async () => {
      try {
        const v = await api.device(reality, vid, faults);
        if (stop) return;
        setView(v);
        setErr(null);
        const key = `${v.instruction?.id ?? ""}|${v.alert.text}|${v.alert.haptic}`;
        if (key !== lastAlert.current) {
          if (lastAlert.current !== "" || v.instruction) {
            if (v.alert.haptic !== "none" && v.instruction) {
              setPulse(v.alert.haptic);
              window.setTimeout(() => setPulse(null), 900);
            }
          }
          lastAlert.current = key;
        }
      } catch (e) {
        if (stop) return;
        const code = (e as { status?: number }).status ?? null;
        setErr({ code, text: String((e as Error).message) });
      }
      if (!stop) timer = window.setTimeout(tick, 1000);
    };
    tick();
    return () => {
      stop = true;
      if (timer) clearTimeout(timer);
    };
  }, [vid, reality, faults]);

  const candidates = useMemo(() => {
    const c = liveBus.present[reality] ? liveBus.realities[reality].curr : null;
    if (!c) return [];
    const out: { id: string; connected: boolean; acting: boolean }[] = [];
    for (let i = 0; i < c.ids.length && out.length < 300; i++) if (c.flags[i] & 1) out.push({ id: c.ids[i], connected: true, acting: !!(c.flags[i] & 2) });
    out.sort((a, b) => Number(b.acting) - Number(a.acting));
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reality, Math.floor(useApp.getState().frameSeq / 10)]);

  return (
    <div className="h-full overflow-auto p-4">
      <div className="mx-auto grid max-w-6xl grid-cols-[320px_1fr] gap-4">
        <div className="space-y-3">
          <div>
            <h1 className="text-lg font-semibold text-slate-100">FLOW Drive emulator</h1>
            <p className="text-xs text-slate-500">
              A virtual device showing what one simulated driver would see. <Badge tone="violet">future concept</Badge> No hardware exists; nothing here is validated
              for real roads.
            </p>
          </div>
          <Panel title="Vehicle">
            <div className="space-y-2">
              <Field label="Reality">
                <div className="flex gap-1">
                  {(["A", "B"] as Reality[]).map((r) => (
                    <button
                      key={r}
                      type="button"
                      disabled={!realities.includes(r)}
                      title={!realities.includes(r) ? `Reality ${r} not running` : undefined}
                      onClick={() => {
                        setReality(r);
                        if (sel) setSel({ reality: r, vid: sel.vid });
                      }}
                      className={`flex-1 rounded border px-2 py-1 text-[11px] disabled:opacity-30 ${reality === r ? "border-accent text-accent" : "border-ink-600 text-slate-400"}`}
                    >
                      {r === "A" ? "A · conventional" : "B · FLOW"}
                    </button>
                  ))}
                </div>
              </Field>
              <div className="text-[11px] text-slate-400">
                Selected: <span className="font-mono text-violet-300">{vid ?? "none"}</span> {vid && <span className="text-slate-600">(click a vehicle in Live, or pick a connected one)</span>}
              </div>
              {realities.length === 0 ? (
                <div className="text-[11px] text-slate-500">No live session. Start one in Live Simulation.</div>
              ) : (
                <div className="max-h-48 overflow-auto rounded border border-ink-700 bg-ink-950/60 p-1">
                  {candidates.length === 0 && <div className="p-1 text-[11px] text-slate-500">No connected vehicles in Reality {reality} right now (adoption 0?).</div>}
                  {candidates.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSel({ reality, vid: c.id })}
                      className={`mr-1 mb-1 rounded px-1.5 py-0.5 font-mono text-[10px] ${vid === c.id ? "bg-violet-500/20 text-violet-200" : c.acting ? "text-lime-300 hover:bg-ink-700" : "text-emerald-300/80 hover:bg-ink-700"}`}
                    >
                      {c.id}
                    </button>
                  ))}
                </div>
              )}
              <div className="text-[10px] text-slate-600">List: connected vehicles in the latest frame; lime = acting on accepted advice.</div>
            </div>
          </Panel>
          <Panel title="Fault injection">
            <div className="space-y-2">
              <Field label="GPS error" hint={`${faults.gps_error_m} m`}>
                <Slider value={faults.gps_error_m} min={0} max={30} step={1} onChange={(v) => setFaults({ ...faults, gps_error_m: v })} />
              </Field>
              <Field label="Latency" hint={`${faults.latency_s} s`}>
                <Slider value={faults.latency_s} min={0} max={30} step={0.5} onChange={(v) => setFaults({ ...faults, latency_s: v })} />
              </Field>
              <Toggle checked={faults.camera_blocked} onChange={(v) => setFaults({ ...faults, camera_blocked: v })} label="Camera blocked" />
              <Toggle checked={faults.connection_lost} onChange={(v) => setFaults({ ...faults, connection_lost: v })} label="Connection lost" />
            </div>
          </Panel>
        </div>
        <div className="flex flex-col items-center justify-center gap-4 py-6">
          {!vid && <div className="rounded-lg border border-dashed border-ink-600 px-6 py-10 text-center text-sm text-slate-500">Select a vehicle to see its device view.</div>}
          {vid && err && err.code === 404 && (
            <div className="rounded-lg border border-ink-600 px-6 py-6 text-center text-sm text-slate-400">
              Vehicle <span className="font-mono">{vid}</span> has arrived / left the network in Reality {reality}.
            </div>
          )}
          {vid && err && err.code !== 404 && <div className="rounded border border-red-500/40 px-4 py-3 font-mono text-[11px] text-red-300">{err.text}</div>}
          {vid && view && !err && <Device v={view} alertPulse={pulse} />}
          {view && !err && (
            <div className="w-[400px] text-[10px] text-slate-600">
              Rendered from GET /api/live/device/{reality}/{vid} (polled 1 s). Lane 0 = rightmost. Haptic animation plays only when the alert changes. Advice is valid only a few simulated seconds — set playback to 1–2× in Live to follow it in real time.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
