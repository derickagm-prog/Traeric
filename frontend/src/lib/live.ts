// Live data bus: the single WebSocket connection to /ws/live and the client-side buffers
// built from it. Vehicle positions here come ONLY from SUMO frames pushed by the backend.
// Heavy per-frame data lives outside React state; components subscribe to `frameSeq`.
import { useEffect } from "react";
import { api, parseLooseJson } from "../api";
import type { Cumulative, Reality, RealityFrame, StepMetrics, WsMsg } from "../api";
import { useApp } from "../store";

export interface ProcFrame {
  t: number;
  ids: string[];
  index: Map<string, number>;
  pos: Float32Array; // lon,lat interleaved (from SUMO)
  speed: Float32Array;
  flags: Uint8Array;
  metrics: Partial<StepMetrics>;
  cumulative: Partial<Cumulative>;
  receivedAt: number;
}

export interface RealityBuffer {
  prev: ProcFrame | null;
  curr: ProcFrame | null;
  /** wall-clock ms between the last two distinct frames (for interpolation pacing) */
  interval: number;
}

export interface HistPoint {
  t: number;
  mean_speed: number | null;
  mean_speed_nb: number | null;
  mean_speed_sb: number | null;
  active: number | null;
  pending: number | null;
  congested_km: number | null;
}

export const HISTORY_LEN = 900;

export const liveBus = {
  realities: { A: { prev: null, curr: null, interval: 200 }, B: { prev: null, curr: null, interval: 200 } } as Record<
    Reality,
    RealityBuffer
  >,
  history: { A: [] as HistPoint[], B: [] as HistPoint[] } as Record<Reality, HistPoint[]>,
  present: { A: false, B: false } as Record<Reality, boolean>,
  ws: null as WebSocket | null,
};

if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__flowLive = liveBus; // e2e test hook (dev only)

function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function clearReality(r: Reality) {
  liveBus.realities[r] = { prev: null, curr: null, interval: 200 };
  liveBus.history[r] = [];
}

function ingest(r: Reality, f: RealityFrame) {
  const buf = liveBus.realities[r];
  if (buf.curr && f.t === buf.curr.t) {
    // same simulated instant (paused / cached frame): refresh metrics only
    buf.curr.metrics = f.metrics ?? {};
    buf.curr.cumulative = f.cumulative ?? {};
    return;
  }
  if (buf.curr && f.t < buf.curr.t) clearReality(r); // a new session started
  const n = f.ids.length;
  const pos = new Float32Array(n * 2);
  for (let i = 0; i < n * 2; i++) pos[i] = f.pos[i];
  const index = new Map<string, number>();
  for (let i = 0; i < n; i++) index.set(f.ids[i], i);
  const now = performance.now();
  const pf: ProcFrame = {
    t: f.t,
    ids: f.ids,
    index,
    pos,
    speed: Float32Array.from(f.speed),
    flags: Uint8Array.from(f.flags),
    metrics: f.metrics ?? {},
    cumulative: f.cumulative ?? {},
    receivedAt: now,
  };
  const b = liveBus.realities[r];
  if (b.curr) b.interval = Math.min(1500, Math.max(50, now - b.curr.receivedAt));
  b.prev = b.curr;
  b.curr = pf;
  const m = f.metrics ?? {};
  const h = liveBus.history[r];
  if (num(m.t) !== null && (!h.length || h[h.length - 1].t !== m.t)) {
    h.push({
      t: m.t as number,
      mean_speed: num(m.mean_speed),
      mean_speed_nb: num(m.mean_speed_nb),
      mean_speed_sb: num(m.mean_speed_sb),
      active: num(m.active),
      pending: num(m.pending),
      congested_km: num(m.congested_km),
    });
    if (h.length > HISTORY_LEN) h.splice(0, h.length - HISTORY_LEN);
  }
}

/** Mount once (App). Keeps one WebSocket open with exponential-backoff reconnect and polls
 * /api/live/status for labels (policy, adoption, error) that frames do not carry. */
export function useLiveSocket() {
  const fps = useApp((s) => s.fps);

  useEffect(() => {
    let closed = false;
    let retry = 500;
    let timer: number | undefined;

    const connect = () => {
      const proto = window.location.protocol === "https:" ? "wss" : "ws";
      const ws = new WebSocket(`${proto}://${window.location.host}/ws/live`);
      liveBus.ws = ws;
      ws.onopen = () => {
        retry = 500;
        useApp.getState().setWsConnected(true);
        ws.send(JSON.stringify({ fps: useApp.getState().fps }));
      };
      ws.onmessage = (ev) => {
        let msg: WsMsg;
        try {
          msg = parseLooseJson<WsMsg>(ev.data as string);
        } catch {
          return;
        }
        const st = useApp.getState();
        if (msg.type === "frame") {
          (["A", "B"] as Reality[]).forEach((r) => {
            const f = msg.realities[r];
            liveBus.present[r] = !!f;
            if (f) ingest(r, f);
            else clearReality(r);
          });
          if (st.status && st.status.state !== msg.state) st.setStatus({ ...st.status, state: msg.state });
        } else {
          liveBus.present = { A: false, B: false };
          clearReality("A");
          clearReality("B");
          const { type: _t, ...rest } = msg;
          void _t;
          st.setStatus(rest);
        }
        st.bumpFrame();
      };
      ws.onclose = () => {
        useApp.getState().setWsConnected(false);
        if (liveBus.ws === ws) liveBus.ws = null;
        if (!closed) {
          timer = window.setTimeout(connect, retry);
          retry = Math.min(retry * 2, 8000);
        }
      };
      ws.onerror = () => ws.close();
    };
    connect();
    return () => {
      closed = true;
      if (timer) clearTimeout(timer);
      liveBus.ws?.close();
    };
  }, []);

  useEffect(() => {
    const ws = liveBus.ws;
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ fps }));
  }, [fps]);

  // status + backend health polling
  useEffect(() => {
    let stop = false;
    const tick = async () => {
      try {
        const s = await api.liveStatus();
        if (stop) return;
        useApp.getState().setStatus(s);
        useApp.getState().setBackendUp(true);
      } catch {
        if (stop) return;
        useApp.getState().setBackendUp(false);
        useApp.getState().setStatus(null);
      }
    };
    tick();
    const id = window.setInterval(tick, 2000);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, []);
}

/** Interpolated (or raw) positions for one reality, between the last two REAL frames only.
 * alpha ∈ [0,1] is clamped: we never extrapolate past the latest SUMO frame. */
export function currentPositions(r: Reality, interpolate: boolean, out?: Float32Array): Float32Array | null {
  const { prev, curr, interval } = liveBus.realities[r];
  if (!curr) return null;
  const n = curr.ids.length;
  const res = out && out.length === n * 2 ? out : new Float32Array(n * 2);
  if (!interpolate || !prev) {
    res.set(curr.pos);
    return res;
  }
  const alpha = Math.max(0, Math.min(1, (performance.now() - curr.receivedAt) / interval));
  for (let i = 0; i < n; i++) {
    const j = prev.index.get(curr.ids[i]);
    if (j === undefined) {
      res[2 * i] = curr.pos[2 * i];
      res[2 * i + 1] = curr.pos[2 * i + 1];
    } else {
      res[2 * i] = prev.pos[2 * j] + (curr.pos[2 * i] - prev.pos[2 * j]) * alpha;
      res[2 * i + 1] = prev.pos[2 * j + 1] + (curr.pos[2 * i + 1] - prev.pos[2 * j + 1]) * alpha;
    }
  }
  return res;
}

export function interpolationDone(r: Reality): boolean {
  const { prev, curr, interval } = liveBus.realities[r];
  if (!curr || !prev) return true;
  return performance.now() - curr.receivedAt >= interval;
}
