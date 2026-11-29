import { useEffect, useRef } from 'react';
import { CosmosRenderer } from './cosmos/CosmosRenderer';

/**
 * The universe, seen from inside. All drawing happens outside React, straight
 * from simulation frames; see cosmos/CosmosRenderer.ts.
 */
export function UniverseView() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let view: CosmosRenderer | null = null;
    try {
      view = new CosmosRenderer(el);
    } catch (err) {
      // No WebGL: the simulation and every panel still work, only the picture is missing.
      console.error('GENESIS: the 3D view could not start', err);
      el.dataset.webgl = 'unavailable';
    }
    return () => view?.dispose();
  }, []);

  return <div ref={ref} className="universe-view" />;
}
