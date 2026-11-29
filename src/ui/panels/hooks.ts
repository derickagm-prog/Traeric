import { useEffect, useState, useSyncExternalStore, type RefObject } from 'react';
import { cosmosApi, type ViewOptions, type ZoomLevel } from '../cosmosApi';

export function useCosmosLevel(): ZoomLevel {
  return useSyncExternalStore(cosmosApi.subscribe, () => cosmosApi.level);
}

export function useCosmosOptions(): ViewOptions {
  return useSyncExternalStore(cosmosApi.subscribe, () => cosmosApi.options);
}

/** Content width of an element, tracked with a ResizeObserver. */
export function useWidth(ref: RefObject<HTMLElement>, fallback = 320): number {
  const [w, setW] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const cw = Math.round(entries[0].contentRect.width);
      if (cw > 0) setW(cw);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return w;
}

const PHONE = '(max-width: 720px)';

export function useIsPhone(): boolean {
  const [phone, setPhone] = useState(() => window.matchMedia(PHONE).matches);
  useEffect(() => {
    const mq = window.matchMedia(PHONE);
    const on = () => setPhone(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return phone;
}

/** Re-renders once a second; returns the current wall-clock time. */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}
