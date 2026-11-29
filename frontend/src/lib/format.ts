export const MPH = 2.23694;

export function isNum(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

/** Format a number or show an em dash when the value is missing — never a placeholder number. */
export function fmt(v: unknown, digits = 0): string {
  if (!isNum(v)) return "—";
  return v.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
export function fmtPct(v: unknown, digits = 1): string {
  if (!isNum(v)) return "—";
  return `${(v * 100).toFixed(digits)}%`;
}
export function fmtSignedPct(v: unknown, digits = 2): string {
  if (!isNum(v)) return "—";
  const s = (v * 100).toFixed(digits);
  return `${v > 0 ? "+" : ""}${s}%`;
}
export function fmtSigned(v: unknown, digits = 0): string {
  if (!isNum(v)) return "—";
  const s = fmt(v, digits);
  return v > 0 ? `+${s}` : s;
}
export function mph(mps: unknown): number | null {
  return isNum(mps) ? mps * MPH : null;
}
export function kmh(mps: unknown): number | null {
  return isNum(mps) ? mps * 3.6 : null;
}
export function fmtClock(s: unknown): string {
  if (!isNum(s)) return "—";
  const t = Math.max(0, Math.floor(s));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = t % 60;
  return `${h > 0 ? h + ":" : ""}${String(m).padStart(h > 0 ? 2 : 1, "0")}:${String(sec).padStart(2, "0")}`;
}
export function fmtDate(epochS: unknown): string {
  if (!isNum(epochS)) return "—";
  return new Date(epochS * 1000).toLocaleString();
}

/** OSM names in the network file can carry XML entities (e.g. Florida&apos;s). */
export function decodeEntities(s: string | undefined | null): string {
  if (!s) return "";
  return s
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const v = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

/** Speed ratio (mean / limit) → RGB on a red → amber → yellow → teal ramp. */
export function ratioColor(r: number): [number, number, number] {
  const stops: [number, [number, number, number]][] = [
    [0.0, [127, 29, 29]],
    [0.3, [239, 68, 68]],
    [0.55, [245, 158, 11]],
    [0.75, [250, 204, 21]],
    [0.9, [45, 212, 191]],
    [1.05, [34, 211, 238]],
  ];
  const x = Math.max(0, Math.min(1.05, r));
  for (let i = 1; i < stops.length; i++) {
    if (x <= stops[i][0]) {
      const [x0, c0] = stops[i - 1];
      const [x1, c1] = stops[i];
      const a = (x - x0) / (x1 - x0);
      return [0, 1, 2].map((k) => Math.round(c0[k] + (c1[k] - c0[k]) * a)) as [number, number, number];
    }
  }
  return stops[stops.length - 1][1];
}

export function downloadText(filename: string, text: string, mime = "text/markdown") {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
