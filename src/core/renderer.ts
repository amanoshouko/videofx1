import {
  computeMotion,
  computePenSchedule,
  createSeededRng,
  highlightIndices,
} from './lyrics';
import {
  getCompiledGlyph,
  paintCompiledGlyph,
  type CompiledGlyph,
} from './glyphStrokeEngine';
import type { KanjiVGMap, RenderParams, RGB, Segment, StyleCode } from './types';

export interface RenderedBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

const ROTATE_VERT_CHARS = new Set(Array.from('ー―…〜～（）()「」『』【】《》〈〉［］—'));
const PUNCT_OFFSET_CHARS = new Set(Array.from('。、，．'));

function rgbaStr([r, g, b]: RGB, a = 1): string {
  return `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${Math.max(0, Math.min(1, a))})`;
}

function easeOutCubic(p: number): number {
  const c = Math.max(0, Math.min(1, p));
  return 1 - Math.pow(1 - c, 3);
}

function isKana(ch: string): boolean {
  const code = ch.codePointAt(0) ?? 0;
  return (code >= 0x3041 && code <= 0x3096) || (code >= 0x30a1 && code <= 0x30f6);
}

/**
 * Evaluates a cubic Bezier curve at parameter t in [0, 1].
 */
function evalCubicBezier(
  p0: [number, number],
  c1: [number, number],
  c2: [number, number],
  p3: [number, number],
  t: number,
): [number, number] {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  return [
    mt2 * mt * p0[0] + 3 * mt2 * t * c1[0] + 3 * mt * t2 * c2[0] + t2 * t * p3[0],
    mt2 * mt * p0[1] + 3 * mt2 * t * c1[1] + 3 * mt * t2 * c2[1] + t2 * t * p3[1],
  ];
}

/**
 * Draws an ultra-delicate tapered calligraphic gossamer filament (游丝) along a cubic Bezier up to `progress`.
 * Thickest where it emerges from the exit stroke and lands on the entry stroke, whisper-thin in mid-air.
 */
function drawTaperedFilament(
  ctx: CanvasRenderingContext2D,
  p0: [number, number],
  c1: [number, number],
  c2: [number, number],
  p3: [number, number],
  progress: number,
  startW: number,
  midW: number,
  endW: number,
  color: RGB,
  baseAlpha: number,
) {
  const safeP = Math.max(0, Math.min(1, progress));
  if (safeP <= 0.01) return;

  const steps = 18;
  const maxStep = Math.max(1, Math.ceil(steps * safeP));
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  let prev = p0;
  for (let s = 1; s <= maxStep; s++) {
    const t = Math.min(safeP, s / steps);
    const cur = evalCubicBezier(p0, c1, c2, p3, t);
    const u = (s - 0.5) / steps;
    const edgeWeight =
      u < 0.5
        ? startW * (1 - 2 * u) + midW * (2 * u)
        : midW * (2 - 2 * u) + endW * (2 * u - 1);
    const midDip = 1 - 0.36 * Math.sin(Math.PI * u);
    ctx.strokeStyle = rgbaStr(color, baseAlpha * midDip);
    ctx.lineWidth = Math.max(0.5, edgeWeight);
    ctx.beginPath();
    ctx.moveTo(prev[0], prev[1]);
    ctx.lineTo(cur[0], cur[1]);
    ctx.stroke();
    prev = cur;
  }
  ctx.restore();
}

interface PositionedChar {
  ch: string;
  x: number;
  y: number;
  px: number;
  rotDeg: number;
  index: number;
}

/**
 * Transforms a local glyph-space point (lx, ly) into canvas world space matching
 * the exact translate -> rotate -> shear pipeline used to draw PositionedChar.
 */
function localToWorld(
  ch: PositionedChar,
  lx: number,
  ly: number,
  shear: number,
  dx = 0,
  dy = 0,
): [number, number] {
  const sx = lx - shear * ly;
  const sy = ly;
  const rad = (ch.rotDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return [ch.x + dx + sx * cos - sy * sin, ch.y + dy + sx * sin + sy * cos];
}

function localVecToWorld(
  ch: PositionedChar,
  vx: number,
  vy: number,
  shear: number,
): [number, number] {
  const sx = vx - shear * vy;
  const sy = vy;
  const rad = (ch.rotDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const rx = sx * cos - sy * sin;
  const ry = sx * sin + sy * cos;
  const norm = Math.hypot(rx, ry);
  return norm > 0.001 ? [rx / norm, ry / norm] : [1, 0];
}

function layoutChars(
  text: string,
  params: RenderParams,
  w: number,
  h: number,
  isTypeset: boolean,
): { chars: PositionedChar[]; ratio: number; finalSize: number } {
  const flat = text.replace(/\n/g, '');
  if (!flat) return { chars: [], ratio: 1, finalSize: params.size };

  const margin = Math.round(Math.min(w, h) * 0.055);
  const pad = Math.min(40, Math.round(Math.min(w, h) * 0.06));
  const safeW = Math.max(1, w - 2 * margin - pad);
  const safeH = Math.max(1, h - 2 * margin - pad);
  const size = Math.max(8, params.size);

  const rng = createSeededRng(text);
  const nCh = flat.length;
  const [sMin, sMax] = params.scale_range;
  const [rMin, rMax] = params.rot_range;
  const ampS = (sMax - sMin) * 0.5;
  const ampR = (rMax - rMin) * 0.5;
  const midS = (sMax + sMin) * 0.5;
  const midR = (rMax + rMin) * 0.5;

  const ph1 = rng() * Math.PI * 2;
  const ph2 = rng() * Math.PI * 2;
  const ph3 = rng() * Math.PI * 2;
  const f1 = (Math.PI * 2) / Math.max(2.0, nCh * 0.55);
  const f2 = (Math.PI * 2) / Math.max(1.6, nCh * 0.28);
  const f3 = (Math.PI * 2) / Math.max(1.2, nCh * 0.62);
  const tilt = rng() * 2 - 1;

  const drift = (i: number) =>
    0.55 * Math.sin(f1 * i + ph1) +
    0.3 * Math.sin(f2 * i + ph2) +
    0.15 * Math.sin(f3 * i + ph3);

  const emphasis = new Set<number>();
  if (nCh >= 4) {
    for (let k = 0; k < Math.max(1, Math.floor(nCh / 7)); k++) {
      emphasis.add(Math.floor(rng() * nCh));
    }
  }
  const soft = new Set<number>();
  if (nCh >= 6) {
    for (let k = 0; k < Math.max(1, Math.floor(nCh / 10)); k++) {
      soft.add(Math.floor(rng() * nCh));
    }
  }

  const charSpecs: Array<{ ch: string; px: number; rot: number; dy: number; gap: number }> = [];
  for (let i = 0; i < nCh; i++) {
    const ch = flat[i];
    const wv = drift(i);
    const jitter = rng() * 2 - 1;
    const prog = i / Math.max(1, nCh - 1);

    if (isTypeset) {
      charSpecs.push({ ch, px: size, rot: 0, dy: 0, gap: size * params.gap });
    } else {
      let sc = midS + ampS * (wv * 0.78 + jitter * 0.22) - 0.03 * prog;
      if (emphasis.has(i)) sc *= 1.1;
      else if (soft.has(i)) sc *= 0.92;
      const rot = midR + tilt * ampR * 0.3 + ampR * (wv * 0.5 + jitter * 0.22);
      const dy = size * (wv * 0.055 + jitter * 0.015);
      const gap = size * params.gap * (1 + wv * 0.22 + jitter * 0.1);
      charSpecs.push({ ch, px: Math.max(8, size * sc), rot, dy, gap });
    }
  }

  // Vertical layout (縦書き)
  if (params.vertical) {
    const pitch = 1.12 + params.gap * 0.65;
    let curSize = Math.min(size, Math.floor(safeH / pitch));
    let columns: number[][] = [];
    while (true) {
      const maxPerCol = Math.max(1, Math.floor(safeH / (curSize * pitch)));
      columns = [];
      let cursor = 0;
      for (const line of text.split('\n')) {
        const len = line.length;
        const colCount = Math.max(1, Math.ceil(len / maxPerCol));
        for (let j = 0; j < colCount; j++) {
          const sIdx = Math.floor((j * len) / colCount);
          const eIdx = Math.floor(((j + 1) * len) / colCount);
          const col: number[] = [];
          for (let idx = sIdx; idx < eIdx; idx++) col.push(cursor + idx);
          if (col.length) columns.push(col);
        }
        cursor += len;
      }
      if (columns.length * curSize * pitch <= safeW || curSize <= 10) break;
      curSize = Math.max(10, Math.floor(curSize * 0.94));
    }

    const ratio = curSize / size;
    const step = curSize * pitch;
    const totalW = columns.length * step;
    const maxLen = Math.max(1, ...columns.map((c) => c.length));
    const totalH = maxLen * step;
    const cx = Math.max(
      margin + totalW / 2,
      Math.min(w - margin - totalW / 2, params.x * w),
    );
    const cy = Math.max(
      margin + totalH / 2,
      Math.min(h - margin - totalH / 2, params.y * h),
    );

    const out: PositionedChar[] = [];
    for (let colIdx = 0; colIdx < columns.length; colIdx++) {
      const col = columns[colIdx];
      for (let rowIdx = 0; rowIdx < col.length; rowIdx++) {
        const idx = col[rowIdx];
        const spec = charSpecs[idx];
        let x = cx + totalW / 2 - (colIdx + 0.5) * step;
        let y = cy - totalH / 2 + (rowIdx + 0.5) * step;
        let rot = spec.rot;
        if (ROTATE_VERT_CHARS.has(spec.ch)) rot += 90;
        if (PUNCT_OFFSET_CHARS.has(spec.ch)) {
          x += 0.28 * curSize;
          y -= 0.28 * curSize;
        }
        out.push({ ch: spec.ch, x, y, px: spec.px * ratio, rotDeg: rot, index: idx });
      }
    }
    return { chars: out, ratio, finalSize: curSize };
  }

  // Horizontal / Tilted / Free layout
  const mode = params.layout;
  const isFree = mode === '自由';
  const rad = mode === '斜排' ? ((params.angle ?? -12) * Math.PI) / 180 : 0;
  const sinA = Math.sin(rad);
  const cosA = Math.cos(rad);
  const maxWidth = Math.min(safeW, w * 0.86);

  const advances = charSpecs.map((c) => {
    const isNarrow = /[a-zA-Z0-9\s.,!?'"():;-]/.test(c.ch);
    const isKanaChar = isKana(c.ch);
    const baseFactor = isNarrow ? 0.62 : !isTypeset && isKanaChar ? 0.88 : 0.94;
    return c.px * baseFactor + c.gap;
  });

  const lines: number[][] = [];
  let cursor = 0;
  for (const para of text.split('\n')) {
    const len = para.length;
    const end = cursor + len;
    const paraW = advances.slice(cursor, end).reduce((a, b) => a + b, 0);
    let splits = isFree && len >= 4 && !text.includes('\n') ? 2 : 1;
    if (mode === '横排' && paraW > maxWidth * 1.2) {
      splits = Math.min(4, len, Math.ceil(paraW / maxWidth));
    }
    for (let j = 0; j < splits; j++) {
      const s = cursor + Math.round((j * len) / splits);
      const e = cursor + Math.round(((j + 1) * len) / splits);
      const idxs: number[] = [];
      for (let k = s; k < e; k++) idxs.push(k);
      if (idxs.length) lines.push(idxs);
    }
    cursor = end;
  }

  const lineHeight = size * params.leading;
  const rawCells: Array<{ idx: number; rx: number; ry: number }> = [];
  for (let ln = 0; ln < lines.length; ln++) {
    const idxs = lines[ln];
    const lineW = idxs.reduce((acc, idx) => acc + advances[idx], 0);
    let x = -0.5 * lineW;
    const yBase = (ln - (lines.length - 1) / 2) * lineHeight;
    if (isFree && lines.length > 1) {
      x += ((ln % 2) - 0.5) * size * 1.5;
    }
    for (const idx of idxs) {
      const cx = x + advances[idx] / 2;
      let cy = yBase + charSpecs[idx].dy;
      if (!isTypeset && idxs.length > 2) {
        const u = (cx / Math.max(1, lineW)) * 2;
        cy += size * 0.055 * (u * u - 0.5);
      }
      if (isFree) {
        cy += Math.sin(idx * 1.75) * size * 0.09;
      }
      rawCells.push({
        idx,
        rx: cx * cosA - cy * sinA,
        ry: cy * cosA + cx * sinA,
      });
      x += advances[idx];
    }
  }

  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const cell of rawCells) {
    const adv = advances[cell.idx] * 0.55;
    const halfH = charSpecs[cell.idx].px * 0.7;
    x0 = Math.min(x0, cell.rx - adv);
    x1 = Math.max(x1, cell.rx + adv);
    y0 = Math.min(y0, cell.ry - halfH);
    y1 = Math.max(y1, cell.ry + halfH);
  }

  const ratio = Math.min(1, maxWidth / Math.max(1, x1 - x0), safeH / Math.max(1, y1 - y0));
  const clampOrigin = (val: number, limit: number, low: number, high: number) => {
    const edge = Math.min(
      limit / 2,
      margin + Math.min(20, pad * 0.5) + ((high - low) * ratio) / 2,
    );
    return Math.min(limit - edge, Math.max(edge, limit * val)) - ((low + high) * ratio) / 2;
  };
  const left = clampOrigin(params.x, w, x0, x1);
  const top = clampOrigin(params.y, h, y0, y1);

  const out: PositionedChar[] = rawCells.map((cell) => {
    const spec = charSpecs[cell.idx];
    return {
      ch: spec.ch,
      x: left + cell.rx * ratio,
      y: top + cell.ry * ratio,
      px: spec.px * ratio,
      rotDeg: spec.rot + (mode === '斜排' ? params.angle ?? -12 : 0),
      index: cell.idx,
    };
  });

  return { chars: out, ratio, finalSize: Math.max(8, size * ratio) };
}

/**
 * Draw particle dust gather / dispersion effect matching composition.dust & style_C.
 */
function drawParticleDust(
  ctx: CanvasRenderingContext2D,
  chars: PositionedChar[],
  text: string,
  progress: number,
  color: RGB,
  accent: RGB,
  marked: Set<number>,
  leaving: boolean,
  size: number,
) {
  if (chars.length === 0 || progress >= 0.99 || progress <= 0.005) return;
  const rng = createSeededRng(`dust:${text}`);
  const strength = Math.pow(Math.sin(Math.PI * progress), 1.25);
  const perChar = Math.max(12, Math.min(28, Math.round(220 / Math.max(1, chars.length))));

  ctx.save();
  for (const ch of chars) {
    const col = marked.has(ch.index) ? accent : color;
    for (let k = 0; k < perChar; k++) {
      const ang = rng() * Math.PI * 2;
      const reach = 0.45 + rng() * 1.45;
      const rate = rng();
      const drift = rng();
      const rad = Math.max(0.8, size * (0.011 + 0.02 * rng()));
      const jx = (rng() - 0.5) * ch.px * 0.72;
      const jy = (rng() - 0.5) * ch.px * 0.72;
      const sep = Math.max(0, Math.min(1, (1 - progress) * (1.2 + rate * 0.6) - 0.12));

      let dx: number;
      let dy: number;
      if (leaving) {
        dx = (0.35 + reach) * sep * size * 1.4;
        dy = (-0.9 + (ang / (Math.PI * 2)) * 1.35) * sep * size;
      } else {
        dx = Math.cos(ang) * (0.4 + reach) * size * 1.6 * sep;
        dy = Math.sin(ang) * (0.5 + reach) * size * 0.95 * sep;
      }
      dx += Math.sin((drift + sep) * Math.PI * 2) * sep * size * 0.22;

      const alpha = strength * (0.38 + 0.58 * rate);
      if (alpha < 0.02) continue;
      ctx.fillStyle = rgbaStr(col, alpha);
      ctx.beginPath();
      ctx.arc(ch.x + jx + dx, ch.y + jy + dy, rad, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/**
 * Main frame renderer for a single segment on a transparent RGBA CanvasRenderingContext2D.
 * Uses pixel-exact KanjiVG Voronoi stroke-order reveal (逐笔) and ink-snapped tapered
 * cross-character calligraphic bridges (跨字连笔).
 */
export function drawSegmentToCanvas(
  ctx: CanvasRenderingContext2D,
  t: number,
  seg: Segment,
  globalStyle: StyleCode,
  globalParams: RenderParams,
  w: number,
  h: number,
  kanjiVG: KanjiVGMap | null,
): RenderedBox | null {
  const { t0, dur, text } = seg;
  if (!text || !text.trim() || t < t0 || t >= t0 + dur) return null;

  const style: StyleCode = seg.style ?? globalStyle;
  const params: RenderParams = {
    ...globalParams,
    ...(seg.params.x !== undefined ? { x: seg.params.x } : {}),
    ...(seg.params.y !== undefined ? { y: seg.params.y } : {}),
    ...(seg.params.size !== undefined ? { size: seg.params.size } : {}),
  };

  const elapsed = t - t0;
  const remaining = t0 + dur - t;
  const isTypeset = style !== 'D';
  const motion =
    style === 'D' ? (params.motion ?? (params.write_on ? '书写' : '淡入')) : (params.motion ?? '淡入');

  // Exit fade / ink dispersion / cut
  const exitDur = Math.min(dur * 0.5, Math.max(0, params.exit_dur));
  let exitAlpha = 1;
  let exitDispersion = 1;
  if (params.out_motion !== '切出' && exitDur > 0 && remaining < exitDur) {
    const ep = Math.max(0, Math.min(1, remaining / exitDur));
    if (params.out_motion === '墨散') {
      exitDispersion = ep;
      exitAlpha = ep * ep * (3 - 2 * ep);
    } else {
      exitAlpha = easeOutCubic(ep);
    }
  }

  // Style-specific overrides for legacy A/B/C
  const effectiveParams: RenderParams = { ...params };
  if (style === 'B') {
    effectiveParams.layout = '斜排';
    effectiveParams.angle = -16;
  }

  const { chars, finalSize } = layoutChars(text, effectiveParams, w, h, isTypeset);
  if (chars.length === 0) return null;

  const marked = highlightIndices(text, params.keyword);
  if (style === 'B' && chars.length > 0) {
    marked.add(chars.length - 1);
  }

  // Determine enter duration (when enter_dur is 0, pace smoothly by character count & write_dur)
  const defaultEnter =
    style === 'D'
      ? params.enter_dur > 0
        ? params.enter_dur
        : Math.max(0.45, chars.length * params.write_dur * 0.72)
      : params.enter_dur > 0
        ? params.enter_dur
        : 0.45;
  const enterDur = Math.min(dur * 0.9, Math.max(0, defaultEnter));

  // Build pen schedule for writing motion (逐笔)
  const isWriting =
    (style === 'D' && params.write_on && motion === '书写') ||
    (style === 'M' && motion === '书写');
  const schedule = isWriting ? computePenSchedule(text, enterDur, params.natural, kanjiVG) : null;

  // Particle dust enter (Style C or motion === '光尘')
  const isDustEnter = style === 'C' || motion === '光尘';
  const dustEnterP = isDustEnter && enterDur > 0 ? Math.max(0, Math.min(1, elapsed / enterDur)) : 1;

  // Pre-compile glyphs (LRU cached) whenever writing, dry-brush, or cross_join is active
  const allowCrossJoin =
    params.cross_join &&
    (style === 'D' || (style === 'M' && motion === '书写')) &&
    chars.length > 1;
  const useCompiledEngine = isWriting || params.dry || allowCrossJoin || params.singleWeight;

  const compiledGlyphs: Array<CompiledGlyph | null> = useCompiledEngine
    ? chars.map((ch) =>
        getCompiledGlyph(
          ch.ch,
          ch.px,
          params.weight,
          params.fontFamily,
          params.dry,
          params.bold,
          params.singleWeight,
          params.thicknessName,
          params.natural,
          kanjiVG,
        ),
      )
    : chars.map(() => null);

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, params.opacity * exitAlpha));

  // Edge / glow styling
  const applyEffects = (target: CanvasRenderingContext2D) => {
    if (params.glow) {
      target.shadowColor = rgbaStr(params.color, 0.72);
      target.shadowBlur = Math.max(8, finalSize * 0.24);
      target.shadowOffsetX = 0;
      target.shadowOffsetY = 0;
    } else if (params.edge === 'shadow') {
      target.shadowColor = rgbaStr(params.shade, 0.84);
      target.shadowBlur = Math.max(5, finalSize * 0.14);
      target.shadowOffsetX = 0;
      target.shadowOffsetY = Math.max(1.5, finalSize * 0.042);
    } else {
      target.shadowColor = 'transparent';
      target.shadowBlur = 0;
    }
  };

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  // Pixel-exact, ink-snapped calligraphic cross-character bridges (跨字连笔 / 游丝)
  // Geometrically filtered so hairlines ONLY emerge forward from a right-side exit stroke
  // into a left-side entry stroke — never crossing awkwardly over character bodies!
  if (allowCrossJoin) {
    ctx.save();
    applyEffects(ctx);
    const isExpressive = params.handStyle === '张扬';
    const baseBridgeAlpha = isExpressive ? 0.66 : 0.56;
    const minSpacing = isExpressive ? 1 : 2;
    let lastBridged = -3;

    for (let i = 0; i < chars.length - 1; i++) {
      const a = chars[i];
      const b = chars[i + 1];
      if (/\s|[、。！？!?.,「」『』()（）]/.test(a.ch) || /\s|[、。！？!?.,「」『』()（）]/.test(b.ch)) {
        continue;
      }
      if (i - lastBridged < minSpacing) continue;

      const gA = compiledGlyphs[i];
      const gB = compiledGlyphs[i + 1];
      if (!gA?.exitAnchor || !gB?.entryAnchor) continue;

      // Check same line (horizontal) or same column (vertical)
      if (!params.vertical) {
        if (Math.abs(a.y - b.y) > finalSize * 0.65) continue;
        // Geometric guard: exit must be on the right side of char A, entry on the left/center of char B
        if (gA.exitAnchor.relX < 0.44 || gB.entryAnchor.relX > 0.62) continue;
      } else {
        if (Math.abs(a.x - b.x) > finalSize * 0.65) continue;
        if (gA.exitAnchor.relY < 0.48 || gB.entryAnchor.relY > 0.58) continue;
      }

      // Natural poetic cadence: connect pairs involving kana (like 夏→へ, 空→の, 君→を, 待→っ, っ→た)
      const kanaPair = isKana(a.ch) || isKana(b.ch);
      if (!kanaPair && !isExpressive) continue;

      let bridgeP = 1;
      if (schedule) {
        const wA = schedule[i];
        const wB = schedule[i + 1];
        const bStart = wA.start + wA.dur * 0.88;
        const bEnd = wB.start + wB.dur * 0.12;
        bridgeP = Math.max(0, Math.min(1, (elapsed - bStart) / Math.max(0.025, bEnd - bStart)));
      }
      if (bridgeP <= 0.015) continue;

      const p0 = localToWorld(a, gA.exitAnchor.lx, gA.exitAnchor.ly, params.shear);
      const p3 = localToWorld(b, gB.entryAnchor.lx, gB.entryAnchor.ly, params.shear);

      // Strictly forward bridge flow (never looping backwards)
      if (!params.vertical && p3[0] <= p0[0] + finalSize * 0.05) continue;
      if (params.vertical && p3[1] <= p0[1] + finalSize * 0.05) continue;

      const span = Math.hypot(p3[0] - p0[0], p3[1] - p0[1]);
      if (span < finalSize * 0.1 || span > finalSize * 1.45) continue;

      const outDir = localVecToWorld(a, gA.exitAnchor.tx, gA.exitAnchor.ty, params.shear);
      const inDir = localVecToWorld(b, gB.entryAnchor.tx, gB.entryAnchor.ty, params.shear);
      const handleLen = Math.min(finalSize * 0.34, span * 0.34);
      const sag = params.vertical ? 0 : finalSize * 0.06;
      const maxVert = finalSize * 0.22;
      const clampY = (v: number) => Math.max(-maxVert, Math.min(maxVert, v));

      const c1: [number, number] = [
        p0[0] + Math.max(0.2, outDir[0]) * handleLen,
        p0[1] + clampY(outDir[1] * handleLen * 0.48 + sag),
      ];
      const c2: [number, number] = [
        p3[0] - Math.max(0.2, inDir[0]) * handleLen * 0.8,
        p3[1] - clampY(inDir[1] * handleLen * 0.48 + sag * 0.25),
      ];

      const col = marked.has(a.index) ? params.accent : params.color;
      drawTaperedFilament(
        ctx,
        p0,
        c1,
        c2,
        p3,
        bridgeP,
        Math.max(0.8, finalSize * 0.021),
        Math.max(0.45, finalSize * 0.0085),
        Math.max(0.7, finalSize * 0.016),
        col,
        baseBridgeAlpha,
      );
      lastBridged = i;
    }
    ctx.restore();
  }

  // Draw each character
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const col = marked.has(ch.index) ? params.accent : params.color;

    let charAlpha = 1;
    let dx = 0;
    let dy = 0;
    let scale = 1;
    let strokeP = 1;

    if (style === 'A') {
      const p = enterDur > 0 ? Math.min(1, elapsed / enterDur) : 1;
      const e = easeOutCubic(p);
      charAlpha = e;
      dy = (1 - e) * finalSize * 0.14;
    } else if (style === 'B') {
      const m = computeMotion('滑入', elapsed, enterDur, i, chars.length, ch.px, params.vertical);
      charAlpha = m.alpha;
      dx = m.dx;
      dy = m.dy;
    } else if (isDustEnter) {
      const solidP = Math.max(0, Math.min(1, (dustEnterP - 0.28) / 0.68));
      charAlpha = solidP * solidP * (3 - 2 * solidP);
    } else if (isWriting && schedule) {
      const win = schedule[i];
      strokeP = Math.max(0, Math.min(1, (elapsed - win.start) / Math.max(0.02, win.dur)));
      if (strokeP <= 0.001) continue;
    } else {
      const m = computeMotion(motion, elapsed, enterDur, i, chars.length, ch.px, params.vertical);
      charAlpha = m.alpha;
      dx = m.dx;
      dy = m.dy;
      scale = m.scale;
    }

    if (charAlpha <= 0.005) continue;

    // Ink dispersion left-to-right dissolve on exit
    if (exitDispersion < 0.99 && chars.length > 1) {
      const normX = i / (chars.length - 1);
      const localP = Math.max(0, Math.min(1, (exitDispersion * 1.55 - 1 + normX * 0.55) / 0.55));
      charAlpha *= localP;
      if (charAlpha <= 0.005) continue;
    }

    const px = ch.x + dx;
    const py = ch.y + dy;
    minX = Math.min(minX, px - ch.px * 0.6);
    minY = Math.min(minY, py - ch.px * 0.6);
    maxX = Math.max(maxX, px + ch.px * 0.6);
    maxY = Math.max(maxY, py + ch.px * 0.6);

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, params.opacity * exitAlpha * charAlpha));
    ctx.translate(px, py);
    if (ch.rotDeg) ctx.rotate((ch.rotDeg * Math.PI) / 180);
    if (params.shear) ctx.transform(1, 0, -params.shear, 1, 0, 0);
    if (scale !== 1) ctx.scale(scale, scale);

    applyEffects(ctx);

    // Outline edge pass before fill
    if (params.edge === 'outline') {
      const outlineWeight = params.singleWeight ? 400 : params.weight;
      ctx.font = `${outlineWeight} ${Math.round(ch.px)}px ${params.fontFamily}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(2.5, ch.px * 0.075);
      ctx.strokeStyle = rgbaStr(params.shade, 0.92);
      ctx.strokeText(ch.ch, 0, 0);
    }

    const compiled = compiledGlyphs[i];
    if (compiled) {
      paintCompiledGlyph(ctx, compiled, col, strokeP, isWriting);
    } else {
      ctx.font = `${params.weight} ${Math.round(ch.px)}px ${params.fontFamily}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = rgbaStr(col, 1);
      ctx.fillText(ch.ch, 0, 0);
      if (params.bold > 0) {
        ctx.lineWidth = params.bold * Math.max(0.75, ch.px * 0.013);
        ctx.strokeStyle = rgbaStr(col, 0.72);
        ctx.lineJoin = 'round';
        ctx.strokeText(ch.ch, 0, 0);
      }
    }

    // Subtle stable grain stipple
    if (params.grain) {
      const grng = createSeededRng(`grain:${ch.ch}:${i}`);
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      for (let g = 0; g < 8; g++) {
        ctx.fillRect((grng() - 0.5) * ch.px * 0.7, (grng() - 0.5) * ch.px * 0.7, 1.5, 1.5);
      }
    }

    ctx.restore();
  }

  // Style A accent rule
  if (style === 'A' && params.rule && Number.isFinite(minX)) {
    const p = enterDur > 0 ? easeOutCubic(Math.min(1, elapsed / enterDur)) : 1;
    ctx.save();
    ctx.strokeStyle = rgbaStr(params.accent, 0.92 * params.opacity * exitAlpha * p);
    ctx.lineWidth = Math.max(2, finalSize * 0.028);
    if (params.vertical) {
      const rx = maxX + finalSize * 0.24;
      const midY = (minY + maxY) / 2;
      const halfLen = (maxY - minY) * 0.45 * p;
      ctx.beginPath();
      ctx.moveTo(rx, midY - halfLen);
      ctx.lineTo(rx, midY + halfLen);
      ctx.stroke();
    } else {
      const ry = maxY + finalSize * 0.16;
      const midX = (minX + maxX) / 2;
      const halfLen = (maxX - minX) * 0.42 * p;
      ctx.beginPath();
      ctx.moveTo(midX - halfLen, ry);
      ctx.lineTo(midX + halfLen, ry);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Dust enter / ink dispersion exit particles
  if (isDustEnter && dustEnterP < 0.98) {
    drawParticleDust(
      ctx,
      chars,
      text,
      dustEnterP,
      params.color,
      params.accent,
      marked,
      false,
      finalSize,
    );
  }
  if (exitDispersion < 0.98) {
    drawParticleDust(
      ctx,
      chars,
      text,
      exitDispersion,
      params.color,
      params.accent,
      marked,
      true,
      finalSize,
    );
  }

  ctx.restore();

  if (!Number.isFinite(minX)) return null;
  return {
    x: minX,
    y: minY,
    w: Math.max(24, maxX - minX),
    h: Math.max(24, maxY - minY),
  };
}

/**
 * Renders the alpha transparency checkerboard matching studio.py (#393a42 / #52535b).
 */
export function drawCheckerboard(ctx: CanvasRenderingContext2D, w: number, h: number, tile = 12) {
  ctx.fillStyle = '#393a42';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#52535b';
  for (let y = 0; y < h; y += tile) {
    for (let x = ((y / tile) % 2) * tile; x < w; x += tile * 2) {
      ctx.fillRect(x, y, tile, tile);
    }
  }
}

/**
 * Renders an atmospheric Japanese summer coastal sky backdrop (inspired by 组合工作台.png)
 * when no local video is loaded, so users immediately see how transparent subtitles read over footage.
 */
export function drawDemoScene(ctx: CanvasRenderingContext2D, w: number, h: number, t: number) {
  // Sky gradient
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.64);
  sky.addColorStop(0, '#5a94c8');
  sky.addColorStop(0.55, '#8ec2e2');
  sky.addColorStop(1, '#cbe3ee');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h * 0.64);

  // Soft drifting clouds
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.42)';
  const drift = (t * 8) % (w + 300);
  for (let i = 0; i < 4; i++) {
    const cx = ((i * w * 0.32 + drift) % (w + 300)) - 150;
    const cy = h * (0.16 + (i % 2) * 0.11);
    const rx = w * (0.12 + (i % 3) * 0.04);
    const ry = h * 0.045;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Distant islands silhouette
  ctx.fillStyle = '#739cb4';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.62);
  ctx.quadraticCurveTo(w * 0.18, h * 0.51, w * 0.34, h * 0.62);
  ctx.lineTo(w * 0.52, h * 0.62);
  ctx.quadraticCurveTo(w * 0.65, h * 0.55, w * 0.82, h * 0.62);
  ctx.lineTo(w, h * 0.62);
  ctx.closePath();
  ctx.fill();

  // Shimmering summer sea
  const sea = ctx.createLinearGradient(0, h * 0.62, 0, h);
  sea.addColorStop(0, '#4f9bb6');
  sea.addColorStop(0.5, '#347c9b');
  sea.addColorStop(1, '#1c4d6b');
  ctx.fillStyle = sea;
  ctx.fillRect(0, h * 0.62, w, h * 0.38);

  // Water sparkles
  ctx.fillStyle = 'rgba(225, 248, 255, 0.25)';
  for (let i = 0; i < 24; i++) {
    const sx = (((i * 97 + Math.sin(t * 1.4 + i) * 18) % w) + w) % w;
    const sy = h * 0.65 + ((i * 31) % Math.max(1, Math.floor(h * 0.3)));
    ctx.fillRect(sx, sy, 18 + (i % 5) * 8, 2);
  }

  // Subtle power lines & swaying windchime silhouette
  ctx.strokeStyle = 'rgba(32, 46, 62, 0.42)';
  ctx.lineWidth = Math.max(1, h * 0.0022);
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(0, h * (0.48 + i * 0.04));
    ctx.quadraticCurveTo(w * 0.5, h * (0.51 + i * 0.045), w, h * (0.37 + i * 0.04));
    ctx.stroke();
  }

  // Glass windchime accent on upper right
  const sway = Math.sin(t * 1.6) * 0.06;
  ctx.save();
  ctx.translate(w * 0.67, 0);
  ctx.rotate(sway);
  ctx.strokeStyle = 'rgba(40,56,74,0.55)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, h * 0.14);
  ctx.stroke();

  const bellR = h * 0.14;
  const bellY = h * 0.24;
  const bellGrad = ctx.createRadialGradient(
    -bellR * 0.3,
    bellY - bellR * 0.3,
    bellR * 0.1,
    0,
    bellY,
    bellR,
  );
  bellGrad.addColorStop(0, 'rgba(255,255,255,0.62)');
  bellGrad.addColorStop(0.6, 'rgba(180,226,246,0.34)');
  bellGrad.addColorStop(1, 'rgba(92,158,192,0.45)');
  ctx.fillStyle = bellGrad;
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, bellY, bellR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Paper strip (tanzaku) swaying beneath windchime
  ctx.fillStyle = 'rgba(130, 185, 206, 0.72)';
  ctx.beginPath();
  ctx.moveTo(-bellR * 0.16, bellY + bellR * 0.9);
  ctx.lineTo(bellR * 0.24, bellY + bellR * 0.9);
  ctx.lineTo(bellR * 0.45 + sway * 120, bellY + bellR * 3.1);
  ctx.lineTo(bellR * 0.02 + sway * 120, bellY + bellR * 3.1);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Gentle vignette to keep subtitle readability high
  const vig = ctx.createRadialGradient(
    w * 0.5,
    h * 0.5,
    Math.min(w, h) * 0.25,
    w * 0.5,
    h * 0.5,
    Math.max(w, h) * 0.75,
  );
  vig.addColorStop(0, 'rgba(16,17,22,0)');
  vig.addColorStop(1, 'rgba(16,17,22,0.38)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);
}
