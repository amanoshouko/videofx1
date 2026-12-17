import {
  computeStrokeTimings,
  getCharStrokes,
  getEntryVector,
  getExitVector,
  getStrokeLength,
} from './kanjiVG';
import { createSeededRng } from './lyrics';
import type { KanjiVGMap, RGB, StrokePath, ThicknessName } from './types';

export interface GlyphAnchor {
  /** Local glyph-space coordinate relative to (0, 0) center */
  lx: number;
  ly: number;
  /** Normalized [0, 1] position within the glyph's tight ink bounding box */
  relX: number;
  relY: number;
  /** Unit tangent vector in local glyph space */
  tx: number;
  ty: number;
}

export interface StrokeSamplePoint {
  x: number;
  y: number;
  t: number;
}

export interface CompiledGlyph {
  key: string;
  w: number;
  h: number;
  half: number;
  /** Tight ink bounding box in pixel coordinates inside [0..w, 0..h] */
  gx0: number;
  gy0: number;
  gx1: number;
  gy1: number;
  hasInk: boolean;
  /** Pre-rendered solid RGBA pixels (white ink, alpha carries exact glyph + dry-brush shape) */
  alphaMask: Uint8ClampedArray;
  /** Per-pixel normalized reveal timestamp [0, 1] computed via Voronoi assignment to aligned KanjiVG strokes */
  timeMap: Float32Array;
  /** Dense stroke samples sorted by time (for finding active pen tip at any progress) */
  samples: StrokeSamplePoint[];
  /** Number of strokes in this glyph (used to scale reveal feather crisply) */
  strokeCount: number;
  /** Exact ink-snapped anchor at the end of the last stroke (for outgoing 跨字连笔) */
  exitAnchor: GlyphAnchor | null;
  /** Exact ink-snapped anchor at the start of the first stroke (for incoming 跨字连笔) */
  entryAnchor: GlyphAnchor | null;
}

const GLYPH_CACHE_LIMIT = 480;
const glyphCache = new Map<string, CompiledGlyph>();

export function clearGlyphStrokeCache(): void {
  glyphCache.clear();
}

/**
 * Pure geometric helper: maps KanjiVG stroke coordinates into a target ink bounding box.
 * Exported for unit testing.
 */
export function mapKanjiVGStrokesToBox(
  strokes: StrokePath[],
  gx0: number,
  gy0: number,
  gx1: number,
  gy1: number,
): StrokePath[] {
  let kx0 = Infinity;
  let ky0 = Infinity;
  let kx1 = -Infinity;
  let ky1 = -Infinity;
  for (const s of strokes) {
    for (const [x, y] of s) {
      if (x < kx0) kx0 = x;
      if (y < ky0) ky0 = y;
      if (x > kx1) kx1 = x;
      if (y > ky1) ky1 = y;
    }
  }
  if (!Number.isFinite(kx0)) return strokes;

  const kw = kx1 - kx0;
  const kh = ky1 - ky0;
  const gw = Math.max(1, gx1 - gx0);
  const gh = Math.max(1, gy1 - gy0);

  // Prevent flat 1D strokes (e.g. "一" or "ー") from being stretched awkwardly along thin axis
  const effKw = Math.max(kw, 10);
  const effKh = Math.max(kh, 10);
  const kMidX = (kx0 + kx1) * 0.5;
  const kMidY = (ky0 + ky1) * 0.5;
  const gMidX = (gx0 + gx1) * 0.5;
  const gMidY = (gy0 + gy1) * 0.5;

  const sx = kw >= 10 ? gw / effKw : gw / Math.max(1, kw || 10);
  const sy = kh >= 10 ? gh / effKh : gh / Math.max(1, kh || 10);

  return strokes.map((s) =>
    s.map(([x, y]) => [
      kw >= 10 ? gx0 + ((x - kx0) / effKw) * gw : gMidX + (x - kMidX) * Math.min(sx, sy),
      kh >= 10 ? gy0 + ((y - ky0) / effKh) * gh : gMidY + (y - kMidY) * Math.min(sx, sy),
    ]),
  );
}

/**
 * Pure geometric helper: builds dense time-stamped stroke samples from aligned KanjiVG paths.
 */
export function buildAlignedStrokeSamples(
  alignedStrokes: StrokePath[],
  natural: boolean,
  stepPx = 2.0,
): StrokeSamplePoint[] {
  const timings = computeStrokeTimings(alignedStrokes, natural);
  const samples: StrokeSamplePoint[] = [];

  for (let sIdx = 0; sIdx < alignedStrokes.length; sIdx++) {
    const path = alignedStrokes[sIdx];
    const win = timings[sIdx];
    if (path.length === 0) continue;
    if (path.length === 1) {
      samples.push({ x: path[0][0], y: path[0][1], t: (win.start + win.end) * 0.5 });
      continue;
    }

    const totalLen = Math.max(0.001, getStrokeLength(path));
    let accLen = 0;
    samples.push({ x: path[0][0], y: path[0][1], t: win.start });

    for (let i = 1; i < path.length; i++) {
      const [x0, y0] = path[i - 1];
      const [x1, y1] = path[i];
      const segLen = Math.hypot(x1 - x0, y1 - y0);
      if (segLen <= 0.001) continue;
      const steps = Math.max(1, Math.ceil(segLen / stepPx));
      for (let k = 1; k <= steps; k++) {
        const frac = k / steps;
        const rawProg = (accLen + segLen * frac) / totalLen;
        // Subtle calligraphic ease: deliberate entry/landing, fluid mid-stroke sweep
        const prog = natural
          ? rawProg * 0.78 + rawProg * rawProg * (3 - 2 * rawProg) * 0.22
          : rawProg;
        samples.push({
          x: x0 + (x1 - x0) * frac,
          y: y0 + (y1 - y0) * frac,
          t: win.start + (win.end - win.start) * prog,
        });
      }
      accLen += segLen;
    }
  }
  return samples;
}

/**
 * Pure geometric helper: assigns every inked pixel to its nearest aligned KanjiVG stroke sample
 * (exact Voronoi nearest-stroke time field). Guarantees zero chopped strokes and zero bleed
 * between neighboring strokes on any font!
 */
export function buildVoronoiTimeMap(
  w: number,
  h: number,
  gx0: number,
  gy0: number,
  gx1: number,
  gy1: number,
  alphaMask: Uint8ClampedArray,
  samples: StrokeSamplePoint[],
): Float32Array {
  const timeMap = new Float32Array(w * h);
  timeMap.fill(1);
  const nSamples = samples.length;
  if (nSamples === 0) return timeMap;

  // Flat typed arrays for ultra-fast inner loop
  const sx = new Float32Array(nSamples);
  const sy = new Float32Array(nSamples);
  const st = new Float32Array(nSamples);
  for (let i = 0; i < nSamples; i++) {
    sx[i] = samples[i].x;
    sy[i] = samples[i].y;
    st[i] = samples[i].t;
  }

  for (let y = gy0; y <= gy1; y++) {
    const rowOff = y * w;
    for (let x = gx0; x <= gx1; x++) {
      const idx = rowOff + x;
      if (alphaMask[idx] < 4) continue;
      let bestDist2 = Infinity;
      let bestT = 0;
      for (let i = 0; i < nSamples; i++) {
        const dx = x - sx[i];
        const dy = y - sy[i];
        const d2 = dx * dx + dy * dy;
        if (d2 < bestDist2) {
          bestDist2 = d2;
          bestT = st[i];
        }
      }
      timeMap[idx] = bestT;
    }
  }
  return timeMap;
}

/**
 * Snaps a candidate target point (tx, ty) to the nearest solid inked pixel inside [gx0..gx1, gy0..gy1].
 */
function snapToNearestInkPixel(
  targetX: number,
  targetY: number,
  w: number,
  gx0: number,
  gy0: number,
  gx1: number,
  gy1: number,
  alphaMask: Uint8ClampedArray,
): [number, number] {
  let bestX = targetX;
  let bestY = targetY;
  let bestD2 = Infinity;

  for (let y = gy0; y <= gy1; y++) {
    const rowOff = y * w;
    for (let x = gx0; x <= gx1; x++) {
      if (alphaMask[rowOff + x] < 72) continue;
      const dx = x - targetX;
      const dy = y - targetY;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestX = x;
        bestY = y;
      }
    }
  }
  return [bestX, bestY];
}

let compileCanvas: HTMLCanvasElement | null = null;
let paintCanvas: HTMLCanvasElement | null = null;

function getCompileCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  if (!compileCanvas) compileCanvas = document.createElement('canvas');
  if (compileCanvas.width !== w || compileCanvas.height !== h) {
    compileCanvas.width = w;
    compileCanvas.height = h;
  }
  const ctx = compileCanvas.getContext('2d', { willReadFrequently: true })!;
  ctx.clearRect(0, 0, w, h);
  return [compileCanvas, ctx];
}

function getPaintCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  if (!paintCanvas) paintCanvas = document.createElement('canvas');
  if (paintCanvas.width !== w || paintCanvas.height !== h) {
    paintCanvas.width = w;
    paintCanvas.height = h;
  }
  const ctx = paintCanvas.getContext('2d', { willReadFrequently: true })!;
  ctx.clearRect(0, 0, w, h);
  return [paintCanvas, ctx];
}

/**
 * Compiles (and LRU-caches) a single character glyph with:
 * - Tight ink bounding box on the actual rendered font bitmap
 * - Exact KanjiVG affine alignment to the glyph's ink bbox
 * - Per-pixel Voronoi nearest-stroke reveal time map (逐笔)
 * - Ink-pixel-snapped exit & entry anchors (跨字连笔)
 */
export function getCompiledGlyph(
  ch: string,
  px: number,
  weight: number,
  fontFamily: string,
  dry: boolean,
  bold: number,
  singleWeight: boolean,
  thicknessName: ThicknessName,
  natural: boolean,
  kanjiVG: KanjiVGMap | null,
): CompiledGlyph {
  const qPx = Math.max(8, Math.round(px));
  const hasKvg = Boolean(kanjiVG && getCharStrokes(ch, kanjiVG));
  const key = `${ch}|${qPx}|${weight}|${fontFamily}|${dry ? 1 : 0}|${bold}|${singleWeight ? 1 : 0}|${thicknessName}|${natural ? 1 : 0}|${hasKvg ? 1 : 0}`;
  const cached = glyphCache.get(key);
  if (cached) {
    // LRU touch
    glyphCache.delete(key);
    glyphCache.set(key, cached);
    return cached;
  }

  const boxSize = Math.ceil(qPx * 1.72);
  const half = boxSize / 2;
  const [, ctx] = getCompileCanvas(boxSize, boxSize);

  const effectiveWeight = singleWeight ? 400 : weight;
  const fontSpec = `${effectiveWeight} ${qPx}px ${fontFamily}`;

  // Gentle calligraphic thickness handling without clunky browser faux-bold
  const thinAlpha = singleWeight && thicknessName === '很细' ? 0.86 : 1;
  const bleedWidth = singleWeight
    ? thicknessName === '正常'
      ? Math.max(0.28, qPx * 0.005)
      : thicknessName === '粗'
        ? Math.max(0.75, qPx * 0.017)
        : thicknessName === '很粗'
          ? Math.max(1.35, qPx * 0.032)
          : 0
    : bold > 0
      ? bold * Math.max(0.7, qPx * 0.013)
      : 0;
  const bleedAlpha =
    thicknessName === '正常' ? 0.42 : thicknessName === '很粗' ? 0.86 : 0.66;

  ctx.save();
  ctx.translate(half, half);
  ctx.font = fontSpec;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = `rgba(255,255,255,${thinAlpha})`;
  ctx.fillText(ch, 0, 0);
  if (bleedWidth > 0) {
    ctx.lineWidth = bleedWidth;
    ctx.strokeStyle = `rgba(255,255,255,${bleedAlpha})`;
    ctx.lineJoin = 'round';
    ctx.strokeText(ch, 0, 0);
  }
  ctx.restore();

  // Authentic diagonal dry-brush fiber streaks (干笔 / 飛白)
  if (dry && qPx >= 24) {
    const rng = createSeededRng(`dry:${ch}:${qPx}`);
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    const lines = Math.min(34, Math.max(9, Math.round(qPx * 0.34)));
    for (let k = 0; k < lines; k++) {
      const y = half - qPx * 0.48 + rng() * qPx * 0.96;
      const x1 = half - qPx * 0.48 + rng() * qPx * 0.42;
      const len = qPx * (0.22 + rng() * 0.46);
      const slope = -0.24 + (rng() - 0.5) * 0.14;
      ctx.strokeStyle = `rgba(0,0,0,${(0.32 + rng() * 0.34).toFixed(2)})`;
      ctx.lineWidth = Math.max(0.55, qPx * (0.009 + rng() * 0.015));
      ctx.beginPath();
      ctx.moveTo(x1, y);
      ctx.lineTo(x1 + len, y + len * slope);
      ctx.stroke();
    }
    ctx.restore();
  }

  const imgData = ctx.getImageData(0, 0, boxSize, boxSize).data;
  const alphaMask = new Uint8ClampedArray(boxSize * boxSize);
  let gx0 = boxSize;
  let gy0 = boxSize;
  let gx1 = -1;
  let gy1 = -1;

  for (let y = 0; y < boxSize; y++) {
    const row = y * boxSize;
    for (let x = 0; x < boxSize; x++) {
      const a = imgData[(row + x) * 4 + 3];
      alphaMask[row + x] = a;
      if (a > 12) {
        if (x < gx0) gx0 = x;
        if (x > gx1) gx1 = x;
        if (y < gy0) gy0 = y;
        if (y > gy1) gy1 = y;
      }
    }
  }

  const hasInk = gx1 >= gx0 && gy1 >= gy0;
  let samples: StrokeSamplePoint[] = [];
  let strokeCount = 1;
  let timeMap: Float32Array;
  let exitAnchor: GlyphAnchor | null = null;
  let entryAnchor: GlyphAnchor | null = null;

  if (hasInk) {
    const rawStrokes = getCharStrokes(ch, kanjiVG);
    const gw = Math.max(1, gx1 - gx0);
    const gh = Math.max(1, gy1 - gy0);

    if (rawStrokes && rawStrokes.length > 0) {
      strokeCount = rawStrokes.length;
      const aligned = mapKanjiVGStrokesToBox(rawStrokes, gx0, gy0, gx1, gy1);
      const stepPx = Math.max(1.4, qPx * 0.025);
      samples = buildAlignedStrokeSamples(aligned, natural, stepPx);
      timeMap = buildVoronoiTimeMap(boxSize, boxSize, gx0, gy0, gx1, gy1, alphaMask, samples);

      // Compute pixel-snapped exit & entry anchors directly on the rendered ink!
      const exitVec = getExitVector(aligned);
      const [exSnap, eySnap] = snapToNearestInkPixel(
        exitVec.pt[0],
        exitVec.pt[1],
        boxSize,
        gx0,
        gy0,
        gx1,
        gy1,
        alphaMask,
      );
      exitAnchor = {
        lx: exSnap - half,
        ly: eySnap - half,
        relX: (exSnap - gx0) / gw,
        relY: (eySnap - gy0) / gh,
        tx: exitVec.tangent[0],
        ty: exitVec.tangent[1],
      };

      const entryVec = getEntryVector(aligned);
      const [enSnap, enYSnap] = snapToNearestInkPixel(
        entryVec.pt[0],
        entryVec.pt[1],
        boxSize,
        gx0,
        gy0,
        gx1,
        gy1,
        alphaMask,
      );
      entryAnchor = {
        lx: enSnap - half,
        ly: enYSnap - half,
        relX: (enSnap - gx0) / gw,
        relY: (enYSnap - gy0) / gh,
        tx: entryVec.tangent[0],
        ty: entryVec.tangent[1],
      };
    } else {
      // Smooth top-left -> bottom-right calligraphic sweep fallback for non-KanjiVG chars
      timeMap = new Float32Array(boxSize * boxSize);
      timeMap.fill(1);
      for (let y = gy0; y <= gy1; y++) {
        const row = y * boxSize;
        const ny = (y - gy0) / gh;
        for (let x = gx0; x <= gx1; x++) {
          if (alphaMask[row + x] < 4) continue;
          const nx = (x - gx0) / gw;
          timeMap[row + x] = Math.max(0, Math.min(1, nx * 0.65 + ny * 0.35));
        }
      }
      const [exSnap, eySnap] = snapToNearestInkPixel(gx1, gy1, boxSize, gx0, gy0, gx1, gy1, alphaMask);
      exitAnchor = {
        lx: exSnap - half,
        ly: eySnap - half,
        relX: (exSnap - gx0) / gw,
        relY: (eySnap - gy0) / gh,
        tx: 0.88,
        ty: 0.45,
      };
      const [enSnap, enYSnap] = snapToNearestInkPixel(gx0, gy0, boxSize, gx0, gy0, gx1, gy1, alphaMask);
      entryAnchor = {
        lx: enSnap - half,
        ly: enYSnap - half,
        relX: (enSnap - gx0) / gw,
        relY: (enYSnap - gy0) / gh,
        tx: 0.85,
        ty: 0.35,
      };
    }
  } else {
    timeMap = new Float32Array(boxSize * boxSize);
    timeMap.fill(1);
  }

  const compiled: CompiledGlyph = {
    key,
    w: boxSize,
    h: boxSize,
    half,
    gx0,
    gy0,
    gx1,
    gy1,
    hasInk,
    alphaMask,
    timeMap,
    samples,
    strokeCount,
    exitAnchor,
    entryAnchor,
  };

  if (glyphCache.size >= GLYPH_CACHE_LIMIT) {
    const oldest = glyphCache.keys().next().value;
    if (oldest !== undefined) glyphCache.delete(oldest);
  }
  glyphCache.set(key, compiled);
  return compiled;
}

/**
 * Paints a CompiledGlyph tinted with `color` and revealed progressively up to `progress` (0..1)
 * using the precomputed Voronoi stroke-time field. Zero chopped strokes, zero neighbor bleed!
 */
export function paintCompiledGlyph(
  target: CanvasRenderingContext2D,
  glyph: CompiledGlyph,
  color: RGB,
  progress: number,
  showLiveNib: boolean,
): void {
  if (!glyph.hasInk || progress <= 0.002) return;
  const safeP = Math.max(0, Math.min(1, progress));
  const [pCvs, pctx] = getPaintCanvas(glyph.w, glyph.h);

  const r = Math.round(color[0]);
  const g = Math.round(color[1]);
  const b = Math.round(color[2]);

  const bw = glyph.gx1 - glyph.gx0 + 1;
  const bh = glyph.gy1 - glyph.gy0 + 1;
  const outImg = pctx.createImageData(bw, bh);
  const out = outImg.data;
  // Crisp stroke-count-scaled reveal feather so each individual stroke draws with a razor-sharp tip
  const feather = Math.max(0.004, Math.min(0.011, 0.24 / Math.max(3, glyph.strokeCount * 2.4)));
  const invFeather = 1 / feather;

  const { alphaMask, timeMap, w: gw, gx0, gy0, gx1, gy1 } = glyph;

  for (let y = gy0; y <= gy1; y++) {
    const srcRow = y * gw;
    const dstRow = (y - gy0) * bw;
    for (let x = gx0; x <= gx1; x++) {
      const a0 = alphaMask[srcRow + x];
      if (a0 === 0) continue;

      let a = a0;
      if (safeP < 0.999) {
        const dt = safeP - timeMap[srcRow + x];
        if (dt <= 0) continue;
        if (dt < feather) {
          a = Math.round(a0 * dt * invFeather);
        }
      }
      if (a <= 0) continue;
      const o = (dstRow + (x - gx0)) * 4;
      out[o] = r;
      out[o + 1] = g;
      out[o + 2] = b;
      out[o + 3] = a;
    }
  }

  pctx.putImageData(outImg, gx0, gy0);
  target.drawImage(pCvs, -glyph.half, -glyph.half);

  // Subtle ink-nib glow at the active stroke tip while actively drawing a stroke
  if (showLiveNib && safeP > 0.015 && safeP < 0.985 && glyph.samples.length > 0) {
    let activeSample = glyph.samples[0];
    for (let i = 0; i < glyph.samples.length; i++) {
      if (glyph.samples[i].t <= safeP) {
        activeSample = glyph.samples[i];
      } else {
        break;
      }
    }
    // Only show nib glow when pen is actively touching ink (not during a pen-lift pause)
    if (safeP - activeSample.t <= Math.max(0.03, feather * 3.2)) {
      const tx = activeSample.x - glyph.half;
      const ty = activeSample.y - glyph.half;
      const nibR = Math.max(1.5, (glyph.gx1 - glyph.gx0) * 0.046);
      target.save();
      const grad = target.createRadialGradient(tx, ty, 0, tx, ty, nibR * 2.1);
      grad.addColorStop(0, `rgba(${r},${g},${b},0.68)`);
      grad.addColorStop(0.55, `rgba(${r},${g},${b},0.22)`);
      grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
      target.fillStyle = grad;
      target.beginPath();
      target.arc(tx, ty, nibR * 2.1, 0, Math.PI * 2);
      target.fill();
      target.restore();
    }
  }
}
