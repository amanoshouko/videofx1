import type { KanjiVGMap, StrokePath, StrokePoint } from './types';

let cachedMap: KanjiVGMap | null = null;
let loadPromise: Promise<KanjiVGMap | null> | null = null;

/**
 * Loads and gunzips the bundled 6,697-character KanjiVG stroke-order dataset in the browser.
 */
export async function loadKanjiVG(): Promise<KanjiVGMap | null> {
  if (cachedMap) return cachedMap;
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    try {
      const resp = await fetch('/assets/kanjivg.json.gz');
      if (!resp.ok || !resp.body) return null;

      let text: string;
      if (typeof DecompressionStream !== 'undefined') {
        const ds = new DecompressionStream('gzip');
        const decompressed = resp.body.pipeThrough(ds);
        text = await new Response(decompressed).text();
      } else {
        return null;
      }

      const parsed = JSON.parse(text) as KanjiVGMap;
      cachedMap = parsed;
      return parsed;
    } catch {
      return null;
    }
  })();

  return loadPromise;
}

export function getCachedKanjiVG(): KanjiVGMap | null {
  return cachedMap;
}

export function getCharStrokes(ch: string, map: KanjiVGMap | null): StrokePath[] | null {
  if (!map || !ch) return null;
  const code = ch.codePointAt(0);
  if (code === undefined) return null;
  const hex = code.toString(16).padStart(4, '0');
  const strokes = map[hex];
  return strokes && strokes.length > 0 ? strokes : null;
}

export function getStrokeLength(path: StrokePath): number {
  let len = 0;
  for (let i = 1; i < path.length; i++) {
    len += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
  }
  return len;
}

export function strokeTotalLength(strokes: StrokePath[]): number {
  let total = 0;
  for (const s of strokes) {
    total += getStrokeLength(s);
  }
  return Math.max(1, total);
}

export interface StrokeTimingWindow {
  start: number;
  end: number;
  len: number;
}

/**
 * Computes normalized [0, 1] per-stroke timing windows matching calligraphic pen rhythm.
 * When `natural` is enabled, inserts tiny pen-lift pauses between strokes and weights
 * duration sublinearly by stroke length (fast short flicks, measured long sweeps).
 */
export function computeStrokeTimings(
  strokes: StrokePath[],
  natural: boolean,
): StrokeTimingWindow[] {
  if (strokes.length === 0) return [];
  const rawLens = strokes.map((s) => Math.max(4, getStrokeLength(s)));
  const weights = rawLens.map((l) => (natural ? Math.pow(l, 0.76) : l));
  const avgWeight = weights.reduce((a, b) => a + b, 0) / weights.length;
  const liftGap = natural && strokes.length > 1 ? avgWeight * 0.24 : 0;
  const totalSpan =
    weights.reduce((a, b) => a + b, 0) + liftGap * Math.max(0, strokes.length - 1);

  const out: StrokeTimingWindow[] = [];
  let cursor = 0;
  for (let i = 0; i < strokes.length; i++) {
    const start = cursor / totalSpan;
    const end = (cursor + weights[i]) / totalSpan;
    out.push({ start, end, len: rawLens[i] });
    cursor += weights[i] + liftGap;
  }
  return out;
}

export function samplePointAlongStroke(path: StrokePath, frac: number): StrokePoint {
  if (path.length === 0) return [54.5, 54.5];
  if (path.length === 1 || frac <= 0) return path[0];
  if (frac >= 1) return path[path.length - 1];

  const total = getStrokeLength(path);
  if (total <= 0.001) return path[0];
  let target = total * frac;
  for (let i = 1; i < path.length; i++) {
    const [x0, y0] = path[i - 1];
    const [x1, y1] = path[i];
    const seg = Math.hypot(x1 - x0, y1 - y0);
    if (seg <= 0.0001) continue;
    if (target <= seg) {
      const f = target / seg;
      return [x0 + (x1 - x0) * f, y0 + (y1 - y0) * f];
    }
    target -= seg;
  }
  return path[path.length - 1];
}

export interface StrokeVector {
  pt: StrokePoint;
  tangent: StrokePoint;
}

/**
 * Returns the exact exit point and unit outgoing tangent of a character's final KanjiVG stroke.
 */
export function getExitVector(strokes: StrokePath[]): StrokeVector {
  const last = strokes[strokes.length - 1];
  const end = last[last.length - 1];
  const prev = last[Math.max(0, last.length - 3)];
  const dx = end[0] - prev[0];
  const dy = end[1] - prev[1];
  const norm = Math.hypot(dx, dy);
  return {
    pt: end,
    tangent: norm > 0.5 ? [dx / norm, dy / norm] : [0.88, 0.46],
  };
}

/**
 * Returns the exact entry point and unit incoming tangent of a character's first KanjiVG stroke.
 */
export function getEntryVector(strokes: StrokePath[]): StrokeVector {
  const first = strokes[0];
  const start = first[0];
  const next = first[Math.min(first.length - 1, 2)];
  const dx = next[0] - start[0];
  const dy = next[1] - start[1];
  const norm = Math.hypot(dx, dy);
  return {
    pt: start,
    tangent: norm > 0.5 ? [dx / norm, dy / norm] : [0.85, 0.42],
  };
}

/**
 * Maps a point from KanjiVG's 0..109 SVG coordinate box to local centered glyph coordinates.
 */
export function mapKanjiVGPointToLocal(pt: StrokePoint, px: number): [number, number] {
  const scale = (px * 0.88) / 109;
  return [(pt[0] - 54.5) * scale, (pt[1] - 54.5) * scale];
}
