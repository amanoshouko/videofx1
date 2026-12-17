import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkOverrun,
  computeMotion,
  computePenSchedule,
  detectOnset,
  fmtMmss,
  highlightIndices,
  matchTime,
  parseLyrics,
  scanLyricLines,
  splitLyricLineAtTime,
  splitSuffix,
  updateLineOverrides,
} from './lyrics';
import {
  buildCollectionPatch,
  buildPenPatch,
  DEFAULT_STYLE_STATE,
  stateToRenderParams,
} from './styleBank';
import {
  computeStrokeTimings,
  getEntryVector,
  getExitVector,
  samplePointAlongStroke,
} from './kanjiVG';
import {
  buildAlignedStrokeSamples,
  buildVoronoiTimeMap,
  mapKanjiVGStrokesToBox,
} from './glyphStrokeEngine';

test('splitSuffix parses @A~@D and @x/@y/@size right-to-left with rightmost precedence', () => {
  const res = splitSuffix('雨の下、星を隠した @B @x=0.35 @y=0.65 @size=88 @x=0.42');
  assert.equal(res.body, '雨の下、星を隠した');
  assert.equal(res.style, 'B');
  assert.deepEqual(res.params, { x: 0.42, y: 0.65, size: 88 });
  assert.equal(res.errors.length, 0);
});

test('splitSuffix reports out-of-range size and coordinate errors', () => {
  const res = splitSuffix('テスト @x=1.5 @size=999');
  assert.equal(res.errors.length, 2);
  assert.equal(res.params.x, undefined);
  assert.equal(res.params.size, undefined);
});

test('matchTime parses mm:ss.xx, [sec], and raw sec+space without misparsing 12時の鐘', () => {
  assert.deepEqual(matchTime('[00:12.40] だから僕は音楽を辞めた'), {
    t0: 12.4,
    body: 'だから僕は音楽を辞めた',
  });
  assert.deepEqual(matchTime('01:02.50 テスト'), { t0: 62.5, body: 'テスト' });
  assert.deepEqual(matchTime('12.4 テスト'), { t0: 12.4, body: 'テスト' });
  assert.deepEqual(matchTime('12時の鐘'), { t0: null, body: '12時の鐘' });
});

test('parseLyrics handles comments, overlap, offset, \\n and reports untimed lines', () => {
  const raw = [
    '# comment line',
    '[00:01.00] 一行目\\n改行',
    '[00:04.00] 二行目 @B @size=110',
    '未定时句子',
  ].join('\n');
  const { segs, errors, rows } = parseLyrics(raw, { overlap: 0.12, offset: 0.25 });
  assert.equal(rows.length, 3);
  assert.equal(segs.length, 2);
  assert.equal(errors.length, 1);
  assert.equal(segs[0].t0, 1.25);
  assert.equal(segs[0].dur, 3.12);
  assert.equal(segs[0].text, '一行目\n改行');
  assert.equal(segs[1].style, 'B');
  assert.equal(segs[1].params.size, 110);
});

test('checkOverrun distinguishes over (off-video) vs cut (clipped tail)', () => {
  const { segs } = parseLyrics('[00:01.00] A\n[00:08.50] B\n[00:12.00] C');
  const { over, cut } = checkOverrun(segs, 10.0);
  assert.equal(over.length, 1);
  assert.equal(over[0].text, 'C');
  assert.equal(cut.length, 1);
  assert.equal(cut[0].text, 'B');
});

test('updateLineOverrides writes valid overrides and rejects invalid input', () => {
  const src = '[00:02.00] 青空の下 @B';
  const ok = updateLineOverrides(src, 1, { x: '0.35', y: '0.72', size: '90' });
  assert.equal(ok.error, undefined);
  assert.equal(ok.lyrics, '[00:02.00] 青空の下 @B @x=0.35 @y=0.72 @size=90');

  const bad = updateLineOverrides(src, 1, { size: '500' });
  assert.ok(bad.error);
});

test('splitLyricLineAtTime splits sentence proportionally at playhead', () => {
  const src = '[00:01.00] 青空の下君を待った\n[00:05.00] 次の行';
  const res = splitLyricLineAtTime(src, 1, 3.0, 0, 0.12);
  assert.equal(res.error, undefined);
  assert.equal(res.nextLine, 2);
  const lines = res.lyrics.split('\n');
  assert.equal(lines.length, 3);
  assert.ok(lines[0].startsWith('[00:01.00] '));
  assert.ok(lines[1].startsWith('[00:03.00] '));
  assert.equal(
    lines[0].replace(/^\[[^\]]+\]\s*/, '') + lines[1].replace(/^\[[^\]]+\]\s*/, ''),
    '青空の下君を待った',
  );
});

test('detectOnset finds strongest energy jump within search radius', () => {
  const wave = new Float32Array(200).fill(0.05);
  wave[100] = 0.85;
  wave[101] = 0.9;
  const hit = detectOnset(wave, 0.95, 0.2);
  assert.equal(hit, 1.01);
});

test('styleBank patches preserve position/size/keyword and convert renderParams accurately', () => {
  const cinemaPatch = buildCollectionPatch('电影');
  assert.equal(cinemaPatch.style, 'M');
  assert.equal(cinemaPatch.edge, '柔影');
  assert.equal('size' in cinemaPatch, false);
  assert.equal('keyword' in cinemaPatch, false);

  const penPatch = buildPenPatch('情绪');
  assert.equal(penPatch.style, 'D');
  assert.equal(penPatch.texture, '干笔');
  assert.equal(penPatch.thickness, '粗');

  const nextState = { ...DEFAULT_STYLE_STATE, ...cinemaPatch };
  const rp = stateToRenderParams(nextState);
  assert.equal(rp.edge, 'shadow');
  assert.equal(rp.weight, 420);
  assert.equal(Math.round(rp.gap * 100), 21);
});

test('highlightIndices matches within lines only and never crosses newlines', () => {
  const idx = highlightIndices('青空の下\n青い空', '青空');
  assert.deepEqual([...idx], [0, 1]);
  const noCross = highlightIndices('青\n空', '青空');
  assert.equal(noCross.size, 0);
});

test('computeMotion eases smoothly to exact final state and penSchedule spans enter duration', () => {
  assert.deepEqual(computeMotion('滑入', 1.0, 0.8, 0, 4, 80, false), {
    alpha: 1,
    dx: 0,
    dy: 0,
    scale: 1,
  });
  const mid = computeMotion('弹入', 0.4, 0.8, 1, 4, 80, false);
  assert.ok(mid.alpha > 0 && mid.alpha <= 1);

  const sched = computePenSchedule('青空の下、君を待った', 1.8, true);
  assert.equal(sched.length, 10);
  const last = sched[sched.length - 1];
  assert.ok(Math.abs(last.start + last.dur - 1.8) < 0.05);
});

test('fmtMmss formats timestamps with leading zeros', () => {
  assert.equal(fmtMmss(0), '00:00.00');
  assert.equal(fmtMmss(65.432), '01:05.43');
});

test('scanLyricLines ignores empty lines and BOM', () => {
  const rows = scanLyricLines('\ufeff\n# head\n[00:00.50] テスト');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].line, 3);
});

test('computeStrokeTimings inserts natural pen-lift pauses and spans [0, 1]', () => {
  const strokes: Array<Array<[number, number]>> = [
    [[10, 20], [50, 20]],
    [[30, 10], [30, 90]],
    [[20, 85], [85, 85]],
  ];
  const natural = computeStrokeTimings(strokes, true);
  assert.equal(natural.length, 3);
  assert.equal(natural[0].start, 0);
  assert.ok(Math.abs(natural[2].end - 1) < 1e-6);
  // Natural lift gap between stroke 0 end and stroke 1 start
  assert.ok(natural[1].start > natural[0].end);

  const linear = computeStrokeTimings(strokes, false);
  assert.ok(Math.abs(linear[1].start - linear[0].end) < 1e-6);

  const exit = getExitVector(strokes);
  assert.deepEqual(exit.pt, [85, 85]);
  assert.ok(exit.tangent[0] > 0.9);
  const entry = getEntryVector(strokes);
  assert.deepEqual(entry.pt, [10, 20]);
  const mid = samplePointAlongStroke(strokes[0], 0.5);
  assert.ok(Math.abs(mid[0] - 30) < 1e-6);
});

test('single-weight calligraphy fonts never trigger faux-bold CSS weight', () => {
  const rpNormal = stateToRenderParams(DEFAULT_STYLE_STATE);
  assert.equal(rpNormal.singleWeight, true);
  assert.equal(rpNormal.weight, 400);
  assert.match(rpNormal.fontFamily, /KouzanBrush/);

  const rpBold = stateToRenderParams({ ...DEFAULT_STYLE_STATE, thickness: '粗' });
  assert.equal(rpBold.weight, 400);
  assert.equal(rpBold.thicknessName, '粗');

  const rpSerif = stateToRenderParams({ ...DEFAULT_STYLE_STATE, font_label: '思源宋体（默认）', thickness: '粗' });
  assert.equal(rpSerif.singleWeight, false);
  assert.equal(rpSerif.weight, 800);
});

test('Voronoi KanjiVG stroke alignment maps strokes onto tight ink bbox and orders pixels stroke-by-stroke', () => {
  const strokes: Array<Array<[number, number]>> = [
    [[20, 20], [80, 20]], // stroke 1: top horizontal bar
    [[50, 20], [50, 90]], // stroke 2: vertical stem
  ];
  const mapped = mapKanjiVGStrokesToBox(strokes, 10, 10, 50, 50);
  assert.ok(Math.abs(mapped[0][0][0] - 10) < 1e-6);
  assert.ok(Math.abs(mapped[0][1][0] - 50) < 1e-6);
  assert.ok(Math.abs(mapped[1][1][1] - 50) < 1e-6);

  const samples = buildAlignedStrokeSamples(mapped, true, 2);
  const w = 60;
  const h = 60;
  const alpha = new Uint8ClampedArray(w * h);
  // Inked pixel at start of stroke 1 (10, 10) and end of stroke 2 (30, 50)
  alpha[10 * w + 10] = 255;
  alpha[50 * w + 30] = 255;

  const tMap = buildVoronoiTimeMap(w, h, 10, 10, 50, 50, alpha, samples);
  assert.ok(tMap[10 * w + 10] < 0.15, 'stroke 1 start pixel should reveal first');
  assert.ok(tMap[50 * w + 30] > 0.85, 'stroke 2 end pixel should reveal last');
});

