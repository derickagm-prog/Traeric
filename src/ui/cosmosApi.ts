/**
 * Contract between the 3D view (COSMOS) and the rest of the interface (OBSERVER).
 * The view registers its implementation; panels call it without knowing about three.js.
 */

/** 1 universe · 2 regions and networks · 3 communities and structures · 4 individual organisms. Level 5 (genome, memory, instructions) is the inspector panel. */
export type ZoomLevel = 1 | 2 | 3 | 4;

export interface ViewOptions {
  /** What an organism's colour encodes. */
  colorBy: 'species' | 'lineage' | 'energy';
  showEnergy: boolean;
  showSignals: boolean;
  /** Short-lived traces of births, transfers, attacks, deaths and emissions. */
  showPulses: boolean;
}

export const DEFAULT_VIEW_OPTIONS: ViewOptions = {
  colorBy: 'species',
  showEnergy: true,
  showSignals: true,
  showPulses: true,
};

export type NodeClickHandler = (x: number, y: number) => void;

type Listener = () => void;

class CosmosApi {
  level: ZoomLevel = 1;
  options: ViewOptions = { ...DEFAULT_VIEW_OPTIONS };
  /** When set, a click on the universe goes here (creator tools) instead of selecting an organism. */
  clickHandler: NodeClickHandler | null = null;
  /** Radius, in nodes, of the brush drawn under the pointer while a creator tool is active; null for none. */
  brushRadius: number | null = null;
  private listeners = new Set<Listener>();
  private impl: { focusOn(x: number, y: number, level?: ZoomLevel): void; setLevel(level: ZoomLevel): void } | null = null;

  subscribe = (fn: Listener): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  private emit(): void {
    this.listeners.forEach((fn) => fn());
  }

  // ---- called by panels

  /** Moves the camera to a node, optionally changing zoom level. */
  focusOn(x: number, y: number, level?: ZoomLevel): void {
    this.impl?.focusOn(x, y, level);
  }

  setLevel(level: ZoomLevel): void {
    this.impl?.setLevel(level);
  }

  setOptions(patch: Partial<ViewOptions>): void {
    this.options = { ...this.options, ...patch };
    this.emit();
  }

  setClickHandler(handler: NodeClickHandler | null, brushRadius: number | null = null): void {
    this.clickHandler = handler;
    this.brushRadius = handler ? brushRadius : null;
    this.emit();
  }

  // ---- called by the view

  register(impl: CosmosApi['impl']): void {
    this.impl = impl;
  }

  /** The view reports the level implied by the current camera distance. */
  reportLevel(level: ZoomLevel): void {
    if (level !== this.level) {
      this.level = level;
      this.emit();
    }
  }
}

export const cosmosApi = new CosmosApi();
