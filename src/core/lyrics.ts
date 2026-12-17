import type {
  KanjiVGMap,
  LineOverrideParams,
  LyricRow,
  MotionMode,
  Segment,
  StyleCode,
} from './types';

const RE_MMSS = /^\s*\[?\s*(\d{1,3})\s*:\s*(\d{1,2}(?:\.\d+)?)\s*\]?\s*(.*)$/;
const RE_SEC_BR = /^\s*\[\s*(\d{1,4}(?:\.\d+)?)\s*\]\s*(.+)$/;
const RE_SEC_PL = /^\s*(\d{1,4}(?:\.\d+)?)\s+(.+)$/;
const RE_SUFFIX = /\s*@(?:([ABCD])|(x|y|size)=([^\s@]*))\s*$/;

export interface SplitSuffixResult {
  body: string;
  suffix: string;
  style: StyleCode | null;
  params: LineOverrideParams;
  errors: string[];
}

export function splitSuffix(line: string): SplitSuffixResult {
  let body = line;
  const params: LineOverrideParams = {};
  const errors: string[] = [];
  let style: StyleCode | null = null;

  while (true) {
    const m = RE_SUFFIX.exec(body);
    if (!m) break;
    body = body.slice(0, m.index);
    const [, code, key, raw] = m;
    if (code) {
      style = style ?? (code as StyleCode);
      continue;
    }
    const isSize = key === 'size';
    const validNum = isSize ? /^-?\d+$/.test(raw) : /^-?\d+(?:\.\d+)?$/.test(raw);
    const val = isSize ? parseInt(raw, 10) : parseFloat(raw);
    const lo = isSize ? 8 : 0;
    const hi = isSize ? 400 : 1;
    if (!validNum || !Number.isFinite(val) || val < lo || val > hi) {
      errors.push(`@${key}=${raw} 无效（字号 8~400，位置 0~1）`);
    } else if (params[key as keyof LineOverrideParams] === undefined) {
      params[key as keyof LineOverrideParams] = val;
    }
  }

  return {
    body: body.trim(),
    suffix: line.slice(body.length),
    style,
    params,
    errors,
  };
}

export function fmtMmss(t: number): string {
  const safe = Math.max(0, Number.isFinite(t) ? t : 0);
  const totalCs = Math.round(safe * 100);
  const m = Math.floor(totalCs / 6000);
  const cs = totalCs % 6000;
  const secStr = (cs / 100).toFixed(2).padStart(5, '0');
  return `${String(m).padStart(2, '0')}:${secStr}`;
}

export function matchTime(line: string): { t0: number | null; body: string } {
  let m = RE_MMSS.exec(line);
  if (m) {
    return {
      t0: parseInt(m[1], 10) * 60 + parseFloat(m[2]),
      body: m[3].trim(),
    };
  }
  m = RE_SEC_BR.exec(line);
  if (m) {
    return { t0: parseFloat(m[1]), body: m[2].trim() };
  }
  m = RE_SEC_PL.exec(line);
  if (m) {
    return { t0: parseFloat(m[1]), body: m[2].trim() };
  }
  return { t0: null, body: line.trim() };
}

export function scanLyricLines(text: string): LyricRow[] {
  const rows: LyricRow[] = [];
  const rawLines = text.split(/\r?\n/);
  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i].replace(/\ufeff/g, '').trim();
    if (!line || line.startsWith('#')) continue;
    const { t0, body: rawBody } = matchTime(line);
    const { body, suffix, style, params, errors } = splitSuffix(rawBody);
    if (body) {
      rows.push({
        line: i + 1,
        t0,
        text: body,
        suffix,
        style,
        params,
        errors,
      });
    }
  }
  return rows;
}

export interface ParseOptions {
  overlap?: number;
  defaultDur?: number;
  minDur?: number;
  maxDur?: number;
  offset?: number;
}

export function parseLyrics(
  text: string,
  opts: ParseOptions = {},
): { segs: Segment[]; errors: string[]; rows: LyricRow[] } {
  const overlap = opts.overlap ?? 0.12;
  const defaultDur = opts.defaultDur ?? 2.8;
  const minDur = opts.minDur ?? 0.4;
  const maxDur = opts.maxDur ?? 14.0;
  const offset = opts.offset ?? 0;

  const scanned = scanLyricLines(text);
  const timed: Array<{
    t0: number;
    text: string;
    style: StyleCode | null;
    line: number;
    params: LineOverrideParams;
  }> = [];
  const errors: string[] = [];

  for (const r of scanned) {
    if (r.t0 === null) {
      errors.push(`第 ${r.line} 行没时间：${r.text.slice(0, 28)}`);
      continue;
    }
    for (const msg of r.errors) {
      errors.push(`第 ${r.line} 行 ${msg}`);
    }
    timed.push({
      t0: r.t0,
      text: r.text,
      style: r.style,
      line: r.line,
      params: r.params,
    });
  }

  timed.sort((a, b) => a.t0 - b.t0);
  const segs: Segment[] = timed.map((row, i) => {
    const rawDur = i + 1 < timed.length ? timed[i + 1].t0 - row.t0 + overlap : defaultDur;
    const dur = Math.max(minDur, Math.min(rawDur, maxDur));
    return {
      t0: Math.round((row.t0 + offset) * 1000) / 1000,
      dur: Math.round(dur * 1000) / 1000,
      params: row.params,
      text: row.text.replace(/\\n/g, '\n'),
      style: row.style,
      _line: row.line,
    };
  });

  return { segs, errors, rows: scanned };
}

export function checkOverrun(segs: Segment[], vdur: number): { over: Segment[]; cut: Segment[] } {
  if (!vdur || vdur <= 0) return { over: [], cut: [] };
  const over = segs.filter((s) => s.t0 >= vdur - 0.01);
  const cut = segs.filter((s) => s.t0 < vdur - 0.01 && s.t0 + s.dur > vdur - 0.01);
  return { over, cut };
}

/**
 * Replace a 1-based line's timestamp while preserving text and suffix.
 */
export function setLineTimeInLyrics(
  lyrics: string,
  lineNumber: number,
  newTime: number,
  text: string,
  suffix: string,
): string {
  const lines = lyrics.split(/\r?\n/);
  if (lineNumber < 1 || lineNumber > lines.length) return lyrics;
  const stamp = fmtMmss(Math.max(0, newTime));
  lines[lineNumber - 1] = `[${stamp}] ${text}${suffix}`;
  return lines.join('\n');
}

/**
 * Update per-line @x/@y/@size overrides on a 1-based line while preserving timestamp and @A~@D.
 */
export function updateLineOverrides(
  lyrics: string,
  lineNumber: number,
  overrides: { x?: string; y?: string; size?: string },
): { lyrics: string; error?: string } {
  const lines = lyrics.split(/\r?\n/);
  if (lineNumber < 1 || lineNumber > lines.length) {
    return { lyrics, error: '请先在歌词中选中要调整的一行' };
  }
  const raw = lines[lineNumber - 1];
  const { body, style } = splitSuffix(raw);
  if (!body || body.trim().startsWith('#')) {
    return { lyrics, error: '请先在歌词中选中要调整的一行' };
  }

  let suffix = style ? ` @${style}` : '';
  const entries: Array<['x' | 'y' | 'size', string | undefined]> = [
    ['x', overrides.x],
    ['y', overrides.y],
    ['size', overrides.size],
  ];

  for (const [key, valRaw] of entries) {
    const trimmed = (valRaw ?? '').trim();
    if (!trimmed) continue;
    const isSize = key === 'size';
    const okFormat = isSize ? /^-?\d+$/.test(trimmed) : /^-?\d+(?:\.\d+)?$/.test(trimmed);
    const num = isSize ? parseInt(trimmed, 10) : parseFloat(trimmed);
    const lo = isSize ? 8 : 0;
    const hi = isSize ? 400 : 1;
    if (!okFormat || !Number.isFinite(num) || num < lo || num > hi) {
      return { lyrics, error: '横向和纵向填 0~1，字号填 8~400 的整数' };
    }
    suffix += ` @${key}=${num}`;
  }

  lines[lineNumber - 1] = `${body}${suffix}`;
  return { lyrics: lines.join('\n') };
}

/**
 * Split a timed lyric segment at playhead time, matching timeline.py split_clip.
 */
export function splitLyricLineAtTime(
  lyrics: string,
  lineNumber: number,
  playhead: number,
  offset: number,
  overlap: number,
): { lyrics: string; nextLine: number; error?: string } {
  const { segs, rows } = parseLyrics(lyrics, { overlap, offset });
  const segIdx = segs.findIndex((s) => s._line === lineNumber);
  if (segIdx < 0) {
    return { lyrics, nextLine: lineNumber, error: '请将播放头放在至少有两个字的本句中间' };
  }
  const seg = segs[segIdx];
  const row = rows.find((r) => r.line === lineNumber);
  if (!row) {
    return { lyrics, nextLine: lineNumber, error: '请将播放头放在至少有两个字的本句中间' };
  }
  let end = seg.t0 + seg.dur;
  if (segIdx + 1 < segs.length) {
    end = Math.min(end, segs[segIdx + 1].t0);
  }
  const txt = row.text;
  if (!(seg.t0 + 0.05 < playhead && playhead < end - 0.05) || txt.length < 2) {
    return { lyrics, nextLine: lineNumber, error: '请将播放头放在至少有两个字的本句中间' };
  }
  const k = Math.max(
    1,
    Math.min(txt.length - 1, Math.round((txt.length * (playhead - seg.t0)) / (end - seg.t0))),
  );
  if (txt.slice(k - 1, k + 1) === '\\n') {
    return { lyrics, nextLine: lineNumber, error: '不能在换行符处分割' };
  }

  const lines = lyrics.split(/\r?\n/);
  const firstStamp = fmtMmss(Math.max(0, row.t0 ?? 0));
  const secondStamp = fmtMmss(Math.max(0, playhead - offset));
  lines[lineNumber - 1] = `[${firstStamp}] ${txt.slice(0, k).trimEnd()}${row.suffix}`;
  lines.splice(lineNumber, 0, `[${secondStamp}] ${txt.slice(k).trimStart()}${row.suffix}`);
  return { lyrics: lines.join('\n'), nextLine: lineNumber + 1 };
}

/**
 * Port of timeline.py onset(t, radius) for 100 Hz waveform peak arrays.
 */
export function detectOnset(wave: Float32Array | number[] | null, t: number, radius: number): number | null {
  if (!wave || wave.length < 8) return null;
  const lo = Math.max(4, Math.floor((t - radius) * 100));
  const hi = Math.min(wave.length, Math.floor((t + radius) * 100) + 1);
  if (hi <= lo) return null;
  let bestIdx = 0;
  let bestGain = -Infinity;
  for (let i = lo; i < hi; i++) {
    const g = wave[i] - wave[i - 4];
    if (g > bestGain) {
      bestGain = g;
      bestIdx = i - lo;
    }
  }
  return bestGain > 0.08 ? (bestIdx + lo) / 100 : null;
}

/**
 * Port of composition.highlight(text, word): returns character indices (in flat text without \n)
 * matching word without crossing explicit newlines.
 */
export function highlightIndices(text: string, word: string): Set<number> {
  const trimmed = word.trim();
  const active = new Set<number>();
  if (!trimmed) return active;
  let base = 0;
  for (const line of text.split('\n')) {
    let pos = line.indexOf(trimmed);
    while (pos >= 0) {
      for (let k = pos; k < pos + trimmed.length; k++) {
        active.add(base + k);
      }
      pos = line.indexOf(trimmed, pos + trimmed.length);
    }
    base += line.length;
  }
  return active;
}

/**
 * Port of composition.motion(name, elapsed, seconds, i, count, px, vertical).
 */
export function computeMotion(
  name: MotionMode | string,
  elapsed: number,
  seconds: number,
  i: number,
  count: number,
  px: number,
  vertical: boolean,
): { alpha: number; dx: number; dy: number; scale: number } {
  if (seconds <= 0 || name === '静态' || name === '光尘') {
    return { alpha: 1, dx: 0, dy: 0, scale: 1 };
  }
  let progress = elapsed / seconds;
  if ((name === '逐字' || name === '弹入') && count > 1) {
    const win = Math.min(0.58, Math.max(0.13, 1.7 / count));
    progress = (progress - (i * (1 - win)) / (count - 1)) / win;
  }
  if (progress >= 1) return { alpha: 1, dx: 0, dy: 0, scale: 1 };
  if (progress <= 0) return { alpha: 0, dx: 0, dy: 0, scale: 1 };

  const eased = 1 - Math.pow(1 - progress, 3);
  const mult = name === '滑入' ? 0.69 : name === '逐字' ? 0.12 : name === '弹入' ? 0.26 : 0;
  const offset = (1 - eased) * px * mult;
  let scale = 1;
  if (name === '弹入') {
    const q = progress - 1;
    scale = 1 + 0.52 * (3.5 * q * q * q + 2.5 * q * q);
  }
  return {
    alpha: eased,
    dx: vertical ? -offset : 0,
    dy: vertical ? 0 : offset,
    scale,
  };
}

/**
 * Deterministic PRNG seeded from string (matching render.py's random.Random(text) determinism).
 */
export function createSeededRng(seedStr: string): () => number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  let s = h || 0x9e3779b9;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Port of render._pen_cost(ch) using KanjiVG stroke count & travel length when available.
 */
export function penCost(ch: string, kanjiVG?: KanjiVGMap | null): number {
  if (/\s/.test(ch)) return 0.35;
  if (/[、。！？!?.,・…（）()「」『』]/.test(ch)) return 0.34;
  const code = ch.codePointAt(0);
  if (code !== undefined && kanjiVG) {
    const hex = code.toString(16).padStart(4, '0');
    const paths = kanjiVG[hex];
    if (paths && paths.length > 0) {
      let travel = 0;
      for (const p of paths) {
        for (let k = 1; k < p.length; k++) {
          travel += Math.hypot(p[k][0] - p[k - 1][0], p[k][1] - p[k - 1][1]);
        }
      }
      return Math.min(1.96, 0.48 + 0.034 * paths.length + 0.041 * Math.sqrt(travel));
    }
  }
  return ch >= '\u3400' && ch <= '\u9fff' ? 1.34 : 0.9;
}

export interface CharWindow {
  start: number;
  dur: number;
  bridgeDur: number;
}

/**
 * Port of render._pen_schedule(text, bridges, step, duration).
 */
export function computePenSchedule(
  text: string,
  totalDur: number,
  natural: boolean,
  kanjiVG?: KanjiVGMap | null,
): CharWindow[] {
  const flat = text.replace(/\n/g, '');
  const count = flat.length;
  if (count === 0) return [];
  const safeTotal = Math.max(0.05, totalDur);

  if (!natural) {
    const step = safeTotal / Math.max(1, count * 0.72 + 0.28);
    const charDur = Math.min(safeTotal, step * 1.25);
    return Array.from({ length: count }, (_, i) => ({
      start: count > 1 ? (i * (safeTotal - charDur)) / (count - 1) : 0,
      dur: charDur,
      bridgeDur: 0,
    }));
  }

  const breaks = new Set<number>();
  let consumed = 0;
  const parts = text.split('\n');
  for (let p = 0; p < parts.length - 1; p++) {
    consumed += parts[p].length;
    breaks.add(consumed - 1);
  }

  const pause = (i: number): number => {
    if (i + 1 >= count) return 0;
    const ch = flat[i];
    if (breaks.has(i) || '。！？!?…'.includes(ch)) return 0.58;
    if ('、,，.・'.includes(ch)) return 0.39;
    const next = flat[i + 1];
    if ('はをがにとでへも'.includes(ch) && next >= '\u3400' && next <= '\u9fff') return 0.19;
    return 0.045;
  };

  const weights = Array.from({ length: count }, (_, i) =>
    penCost(flat[i], kanjiVG) * (i === count - 1 ? 1.13 : 1),
  );
  const rests = Array.from({ length: count }, (_, i) => pause(i));
  const sumAll =
    weights.reduce((a, b) => a + b, 0) + rests.reduce((a, b) => a + b, 0);
  const scale = safeTotal / Math.max(0.001, sumAll);

  const windows: CharWindow[] = [];
  let cursor = 0;
  for (let i = 0; i < count; i++) {
    windows.push({
      start: cursor,
      dur: weights[i] * scale,
      bridgeDur: 0,
    });
    cursor += (weights[i] + rests[i]) * scale;
  }
  return windows;
}
