import { create } from "zustand";
import type { ExperimentConfig, LiveStatus, Options, Reality } from "./api";

export type Route = "live" | "lab" | "learning" | "discoveries" | "kb" | "drive" | "research";

export interface Palette {
  conventional: string;
  connected: string;
  acting: string;
  slow: string;
  congested: string;
  selected: string;
}
export const DEFAULT_PALETTE: Palette = {
  conventional: "#3b82f6",
  connected: "#22c55e",
  acting: "#a3e635",
  slow: "#facc15",
  congested: "#ef4444",
  selected: "#c084fc",
};

/** Free-flow reference speed for the slow/congested colour thresholds (≈ 60 mph). */
export const REF_SPEED_MPS = 26.8;

export interface Selection {
  reality: Reality;
  vid: string;
}

interface AppState {
  route: Route;
  researchPage: string;
  setRoute: (r: Route, sub?: string) => void;

  backendUp: boolean | null;
  setBackendUp: (v: boolean) => void;

  options: Options | null;
  setOptions: (o: Options) => void;

  config: ExperimentConfig | null;
  setConfig: (c: ExperimentConfig) => void;
  patchConfig: (fn: (c: ExperimentConfig) => ExperimentConfig) => void;
  dual: boolean;
  setDual: (v: boolean) => void;
  playback: number;
  setPlayback: (v: number) => void;

  wsConnected: boolean;
  setWsConnected: (v: boolean) => void;
  status: LiveStatus | null;
  setStatus: (s: LiveStatus | null) => void;
  frameSeq: number;
  bumpFrame: () => void;

  selection: Selection | null;
  setSelection: (s: Selection | null) => void;

  colorMode: "speed" | "connectivity";
  setColorMode: (m: "speed" | "connectivity") => void;
  palette: Palette;
  setPalette: (p: Palette) => void;
  interpolate: boolean;
  setInterpolate: (v: boolean) => void;
  pitch3d: boolean;
  setPitch3d: (v: boolean) => void;
  showSegments: boolean;
  setShowSegments: (v: boolean) => void;
  fps: number;
  setFps: (v: number) => void;

  benchPrefill: boolean;
  setBenchPrefill: (v: boolean) => void;
}

function parseHash(): { route: Route; sub: string } {
  const h = window.location.hash.replace(/^#\/?/, "");
  const [r, sub] = h.split("/");
  const routes: Route[] = ["live", "lab", "learning", "discoveries", "kb", "drive", "research"];
  return { route: (routes.includes(r as Route) ? r : "live") as Route, sub: sub || "" };
}

const initial = parseHash();

export const useApp = create<AppState>((set) => ({
  route: initial.route,
  researchPage: initial.route === "research" ? initial.sub || "overview" : "overview",
  setRoute: (route, sub) => {
    const hash = `#/${route}${sub ? "/" + sub : ""}`;
    if (window.location.hash !== hash) window.location.hash = hash;
    set(route === "research" ? { route, researchPage: sub || "overview" } : { route });
  },

  backendUp: null,
  setBackendUp: (backendUp) => set({ backendUp }),

  options: null,
  setOptions: (options) => set({ options }),

  config: null,
  setConfig: (config) => set({ config }),
  patchConfig: (fn) => set((s) => (s.config ? { config: fn(s.config) } : {})),
  dual: true,
  setDual: (dual) => set({ dual }),
  playback: 10,
  setPlayback: (playback) => set({ playback }),

  wsConnected: false,
  setWsConnected: (wsConnected) => set({ wsConnected }),
  status: null,
  setStatus: (status) => set({ status }),
  frameSeq: 0,
  bumpFrame: () => set((s) => ({ frameSeq: s.frameSeq + 1 })),

  selection: null,
  setSelection: (selection) => set({ selection }),

  colorMode: "speed",
  setColorMode: (colorMode) => set({ colorMode }),
  palette: DEFAULT_PALETTE,
  setPalette: (palette) => set({ palette }),
  interpolate: true,
  setInterpolate: (interpolate) => set({ interpolate }),
  pitch3d: false,
  setPitch3d: (pitch3d) => set({ pitch3d }),
  showSegments: false,
  setShowSegments: (showSegments) => set({ showSegments }),
  fps: 5,
  setFps: (fps) => set({ fps }),

  benchPrefill: false,
  setBenchPrefill: (benchPrefill) => set({ benchPrefill }),
}));

window.addEventListener("hashchange", () => {
  const { route, sub } = parseHash();
  const s = useApp.getState();
  if (s.route !== route || (route === "research" && s.researchPage !== (sub || "overview"))) {
    useApp.setState(route === "research" ? { route, researchPage: sub || "overview" } : { route });
  }
});
