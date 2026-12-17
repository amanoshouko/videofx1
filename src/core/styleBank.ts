import type {
  ArrangementMode,
  CollectionFamily,
  ExitMode,
  FontChoice,
  HandStyleName,
  LayoutChoice,
  MotionMode,
  OutputSettings,
  PenName,
  RenderParams,
  RGB,
  StyleCode,
  StyleState,
  TextureMode,
  ThicknessName,
} from './types';

export const LAYOUTS: readonly LayoutChoice[] = ['横排', '竖排', '斜排', '自由'] as const;
export const MOTIONS: readonly MotionMode[] = ['静态', '淡入', '逐字', '书写', '滑入', '弹入', '光尘'] as const;
export const EXITS: readonly ExitMode[] = ['淡出', '墨散', '切出'] as const;
export const TEXTURES: readonly TextureMode[] = ['清墨', '干笔', '柔光', '颗粒'] as const;
export const EDGES = ['无', '柔影', '描边'] as const;

export const THICKNESS: Record<ThicknessName, { weight: number; bold: number }> = {
  很细: { weight: 250, bold: 0 },
  细: { weight: 420, bold: 0 },
  正常: { weight: 600, bold: 0 },
  粗: { weight: 800, bold: 1 },
  很粗: { weight: 900, bold: 2 },
};

export const THICKNESS_NAMES: readonly ThicknessName[] = ['很细', '细', '正常', '粗', '很粗'] as const;

export const HAND_STYLES: Record<
  HandStyleName,
  { scale_range: [number, number]; rot_range: [number, number] }
> = {
  含蓄: { scale_range: [0.94, 1.06], rot_range: [-3.0, 3.0] },
  自然: { scale_range: [0.88, 1.12], rot_range: [-6.5, 6.5] },
  张扬: { scale_range: [0.8, 1.2], rot_range: [-9.0, 9.0] },
};

export const HAND_STYLE_NAMES: readonly HandStyleName[] = ['含蓄', '自然', '张扬'] as const;

export const STYLE_LABELS: Record<StyleCode, string> = {
  A: 'A 横排淡入',
  B: 'B 斜排滑入',
  C: 'C 粒子聚字',
  D: 'D 手写体',
  M: '组合排版',
};

export const FONT_CHOICES: readonly FontChoice[] = [
  {
    label: '思源宋体（默认）',
    file: null,
    cssFamily: '"Noto Serif SC", "Kaisei Decol", "Songti SC", serif',
    category: 'serif',
  },
  {
    label: 'しょかきさらり行体 ★首选',
    file: 'ShokakiSarari.ttf',
    cssFamily:
      '"ShokakiSarari", "ShokakiSarari(gyotai)", "しょかきさらり(行体)", "しょかきさらり（行体）", "しょかきさらり", "しょかきさらり行体", "shokaki_sarari", "shokaki-sarari", "KouzanBrush", "Zen Kurenaido", cursive',
    category: 'hand',
    singleWeight: true,
  },
  {
    label: '衡山毛筆 (KouzanBrush · 细行书)',
    file: 'KouzanBrush.ttf',
    cssFamily: '"KouzanBrush", "Zen Kurenaido", cursive',
    category: 'hand',
    singleWeight: true,
  },
  {
    label: '佑字・舞 (Yuji Mai · 浓墨行书)',
    file: 'YujiMai-Regular.ttf',
    cssFamily: '"Yuji Mai", "Zhi Mang Xing", "KouzanBrush", cursive',
    category: 'hand',
    singleWeight: true,
  },
  {
    label: '佑字・肅 (Yuji Syuku · 书道)',
    file: 'YujiSyuku-Regular.ttf',
    cssFamily: '"Yuji Syuku", "Long Cang", "LXGW WenKai TC", cursive',
    category: 'hand',
    singleWeight: true,
  },
  {
    label: '佑字・朴 (Yuji Boku · 毛笔)',
    file: 'YujiBoku-Regular.ttf',
    cssFamily: '"Yuji Boku", "Long Cang", cursive',
    category: 'hand',
    singleWeight: true,
  },
  {
    label: '志莽行书 (中文行书)',
    file: 'ZhiMangXing-Regular.ttf',
    cssFamily: '"Zhi Mang Xing", "Yuji Mai", cursive',
    category: 'hand',
    singleWeight: true,
  },
  {
    label: '龙藏体 (中文手写)',
    file: 'LongCang-Regular.ttf',
    cssFamily: '"Long Cang", "Yuji Boku", cursive',
    category: 'hand',
    singleWeight: true,
  },
  {
    label: '流江毛草 (狂草手写)',
    file: 'LiuJianMaoCao-Regular.ttf',
    cssFamily: '"Liu Jian Mao Cao", "Yuji Mai", cursive',
    category: 'hand',
    singleWeight: true,
  },
  {
    label: '霞鹜文楷',
    file: 'LXGWWenKai-Regular.ttf',
    cssFamily: '"LXGW WenKai", "霞鹜文楷", "LXGW WenKai TC", "Klee One", "STKaiti", serif',
    category: 'hand',
  },
  {
    label: 'Noto Sans SC · 黑体',
    file: 'NotoSansSC-VF.ttf',
    cssFamily: '"Noto Sans SC", "Microsoft YaHei UI", sans-serif',
    category: 'sans',
  },
  {
    label: 'WDXL Lubrifont SC',
    file: 'WDXLLubrifontSC-Regular.ttf',
    cssFamily: '"Yusei Magic", "Noto Sans SC", sans-serif',
    category: 'display',
    singleWeight: true,
  },
  {
    label: 'よもぎ (Yomogi)',
    file: 'Yomogi-Regular.ttf',
    cssFamily: '"Yomogi", "Klee One", cursive',
    category: 'hand',
    singleWeight: true,
  },
  {
    label: 'ぜんくれないど (Zen Kurenaido)',
    file: 'ZenKurenaido-Regular.ttf',
    cssFamily: '"Zen Kurenaido", "Klee One", cursive',
    category: 'hand',
    singleWeight: true,
  },
  {
    label: 'クレーOne (Klee One)',
    file: 'KleeOne-Regular.ttf',
    cssFamily: '"Klee One", "LXGW WenKai TC", cursive',
    category: 'hand',
  },
  {
    label: '解星デコール (Kaisei Decol)',
    file: 'KaiseiDecol-Regular.ttf',
    cssFamily: '"Kaisei Decol", "Noto Serif SC", serif',
    category: 'serif',
  },
  {
    label: 'ゆせいマジック (Yusei Magic)',
    file: 'YuseiMagic-Regular.ttf',
    cssFamily: '"Yusei Magic", "Noto Sans SC", sans-serif',
    category: 'display',
    singleWeight: true,
  },
  {
    label: 'はちまるポップ (Hachi Maru Pop)',
    file: 'HachiMaruPop-Regular.ttf',
    cssFamily: '"Hachi Maru Pop", "Yomogi", cursive',
    category: 'display',
    singleWeight: true,
  },
] as const;

const customFonts: FontChoice[] = [];

export function getAllFontChoices(): FontChoice[] {
  return [...customFonts, ...FONT_CHOICES];
}

export function registerCustomFont(label: string, familyName: string, fileName: string): FontChoice {
  const existingIdx = customFonts.findIndex((f) => f.label === label);
  const entry: FontChoice = {
    label,
    file: fileName,
    cssFamily: `"${familyName}", "KouzanBrush", "Zen Kurenaido", cursive`,
    category: 'hand',
    singleWeight: true,
    isCustom: true,
  };
  if (existingIdx >= 0) {
    customFonts[existingIdx] = entry;
  } else {
    customFonts.unshift(entry);
  }
  return entry;
}

export function registerSystemFont(familyName: string): FontChoice {
  const clean = familyName.replace(/["']/g, '').trim();
  const label = `${clean}（系统字体）`;
  const existingIdx = customFonts.findIndex((f) => f.label === label);
  const entry: FontChoice = {
    label,
    file: null,
    cssFamily: `"${clean}", "KouzanBrush", cursive`,
    category: 'hand',
    singleWeight: false,
    isCustom: true,
  };
  if (existingIdx >= 0) {
    customFonts[existingIdx] = entry;
  } else {
    customFonts.unshift(entry);
  }
  return entry;
}

export const HAND_FONT_LABEL = 'しょかきさらり行体 ★首选';

export const PENS: Record<
  PenName,
  {
    thickness: ThicknessName;
    hand_style: HandStyleName;
    texture: TextureMode;
    spacing: string;
    slant: string;
    cross_join: boolean;
  }
> = {
  日记: {
    thickness: '细',
    hand_style: '含蓄',
    texture: '清墨',
    spacing: '4',
    slant: '5',
    cross_join: false,
  },
  夏日: {
    thickness: '正常',
    hand_style: '自然',
    texture: '清墨',
    spacing: '1.5',
    slant: '12',
    cross_join: true,
  },
  情绪: {
    thickness: '粗',
    hand_style: '张扬',
    texture: '干笔',
    spacing: '0',
    slant: '19',
    cross_join: true,
  },
};

export const PEN_NAMES: readonly PenName[] = ['日记', '夏日', '情绪'] as const;

export interface GalleryCardSpec {
  id: string;
  family: CollectionFamily;
  sampleText: string;
  desc: string;
  light: string;
  dark: string;
  fontFile: string | null;
  changes: Partial<StyleState>;
}

export const FAMILY_CARDS: Record<
  CollectionFamily,
  {
    sampleText: string;
    desc: string;
    light: string;
    dark: string;
    fontFile: string | null;
    changes: Partial<StyleState>;
  }
> = {
  手写: {
    sampleText: 'あの夏へ',
    desc: '行书  /  自然运笔',
    light: '#283b46',
    dark: '#15222c',
    fontFile: 'ShokakiSarari.ttf',
    changes: {
      style: 'D',
      motion: '书写',
      enter_dur: '0',
      spacing: '1.5',
      slant: '12',
      opacity: '94',
    },
  },
  电影: {
    sampleText: '光の行方',
    desc: '宋体  /  柔影淡入',
    light: '#503b35',
    dark: '#16151a',
    fontFile: null,
    changes: {
      thickness: '细',
      spacing: '21',
      edge: '柔影',
      enter_dur: '0.85',
      exit_dur: '0.55',
      ink: [255, 240, 215],
    },
  },
  极简: {
    sampleText: '夏の余白',
    desc: '细字  /  竖排逐字',
    light: '#405e65',
    dark: '#1a3037',
    fontFile: 'NotoSansSC-VF.ttf',
    changes: {
      vertical: true,
      thickness: '很细',
      motion: '逐字',
      spacing: '13',
      enter_dur: '1.15',
    },
  },
  设计排版: {
    sampleText: '呼吸\nの跡',
    desc: '错落层次  /  滑入',
    light: '#49334b',
    dark: '#25192e',
    fontFile: null,
    changes: {
      arrangement: '自由',
      motion: '滑入',
      thickness: '粗',
      spacing: '8',
      leading: '130',
      accent: [255, 185, 95],
      enter_dur: '0.65',
    },
  },
  动态文字: {
    sampleText: '鳴り響け',
    desc: '斜排  /  逐字弹入',
    light: '#543043',
    dark: '#201e31',
    fontFile: 'WDXLLubrifontSC-Regular.ttf',
    changes: {
      arrangement: '斜排',
      angle: '-13',
      motion: '弹入',
      thickness: '正常',
      slant: '12',
      spacing: '6',
      ink: [255, 217, 112],
      enter_dur: '0.75',
      exit_dur: '0.15',
    },
  },
  氛围: {
    sampleText: '星の海',
    desc: '光尘聚字  /  墨散',
    light: '#233660',
    dark: '#101530',
    fontFile: 'LXGWWenKai-Regular.ttf',
    changes: {
      motion: '光尘',
      texture: '柔光',
      out_motion: '墨散',
      spacing: '15',
      ink: [192, 231, 255],
      enter_dur: '1.35',
      exit_dur: '0.85',
    },
  },
  常规字幕: {
    sampleText: '明日の話',
    desc: '清晰描边  /  静态',
    light: '#43514b',
    dark: '#212825',
    fontFile: 'NotoSansSC-VF.ttf',
    changes: {
      motion: '静态',
      thickness: '正常',
      edge: '描边',
      spacing: '2',
      out_motion: '切出',
    },
  },
};

export const GALLERY_CARDS: readonly GalleryCardSpec[] = [
  {
    id: '日记',
    family: '手写',
    sampleText: 'あの夏へ',
    desc: '含蓄  /  细笔',
    light: '#4b4142',
    dark: '#26212b',
    fontFile: 'ShokakiSarari.ttf',
    changes: FAMILY_CARDS.手写.changes,
  },
  {
    id: '夏日',
    family: '手写',
    sampleText: 'あの夏へ',
    desc: '自然  /  连笔',
    light: '#304d5f',
    dark: '#162530',
    fontFile: 'ShokakiSarari.ttf',
    changes: FAMILY_CARDS.手写.changes,
  },
  {
    id: '情绪',
    family: '手写',
    sampleText: 'あの夏へ',
    desc: '张扬  /  干笔',
    light: '#4c3740',
    dark: '#231c26',
    fontFile: 'ShokakiSarari.ttf',
    changes: FAMILY_CARDS.手写.changes,
  },
  ...(['电影', '极简', '设计排版', '动态文字', '氛围', '常规字幕'] as const).map((fam) => ({
    id: fam,
    family: fam,
    ...FAMILY_CARDS[fam],
  })),
];

export const DEFAULT_STYLE_STATE: StyleState = {
  style: 'D',
  collection: '手写',
  font_label: HAND_FONT_LABEL,
  size: '68',
  pos_x: '0.5',
  pos_y: '0.62',
  vertical: false,
  arrangement: '横排',
  angle: '-12',
  leading: '123',
  hand_style: '自然',
  cross_join: true,
  thickness: '正常',
  rule: true,
  kana: true,
  write_on: true,
  write_dur: '0.42',
  enter_dur: '0',
  exit_dur: '0.35',
  overlap: '0.12',
  natural: true,
  texture: '清墨',
  edge: '柔影',
  shade: '#0e121d',
  spacing: '1.5',
  slant: '12',
  opacity: '94',
  motion: '书写',
  out_motion: '淡出',
  keyword: '',
  multiline: true,
  ink: [255, 255, 255],
  accent: [255, 188, 115],
  offset: '0.00',
  lead: '0.15',
};

export const DEFAULT_OUTPUT_SETTINGS: OutputSettings = {
  name: 'subs',
  out_dir: './subs_out',
  fmt_prores: true,
  fmt_webm: false,
  fmt_png: false,
  fmt_preview: false,
  fmt_burned: false,
};

export const DEFAULT_SAMPLE_LYRICS = `# 一行一句，时间在前。支持 [00:12.40] / 00:12.40 / 12.4 三种格式
# 行尾可加 @A~@D 换风格，或 @x=0.5 @y=0.7 @size=88 单独排版；# 开头为注释

[00:01.08] 考えたってわからないし
[00:03.20] 青空の下、君を待った
[00:06.10] 風が吹いた正午、昼下がりを抜け出す想像
[00:09.60] ねぇ、これからどうなるんだろうね
[00:12.40] 進め方教わらないんだよ
[00:15.10] 君の目を見た 何も言えず僕は歩いた`;

export function findFontByFile(file: string | null): FontChoice {
  return getAllFontChoices().find((f) => f.file === file) ?? FONT_CHOICES[0];
}

export function findFontByLabel(label: string): FontChoice {
  return getAllFontChoices().find((f) => f.label === label) ?? FONT_CHOICES[0];
}

export function hexToRgb(hex: string, fallback: RGB = [14, 18, 29]): RGB {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return fallback;
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

export function rgbToHex([r, g, b]: RGB): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

/**
 * Port of style_bank.patch(name): returns a partial StyleState patch that preserves
 * user's lyrics, timing, position, size, keyword, and kana setting.
 */
export function buildCollectionPatch(name: string): Partial<StyleState> {
  const isPen = (PEN_NAMES as readonly string[]).includes(name);
  const family: CollectionFamily = isPen ? '手写' : (name as CollectionFamily);
  const spec = FAMILY_CARDS[family] ?? FAMILY_CARDS.手写;
  const font = findFontByFile(spec.fontFile);

  const patch: Partial<StyleState> = {
    arrangement: '横排',
    angle: '-12',
    leading: '123',
    motion: '淡入',
    out_motion: '淡出',
    collection: family,
    style: 'M',
    font_label: font.label,
    vertical: false,
    hand_style: '自然',
    write_on: true,
    natural: true,
    cross_join: true,
    texture: '清墨',
    edge: '无',
    shade: '#0e121d',
    enter_dur: '0.5',
    exit_dur: '0.35',
    thickness: '正常',
    slant: '0',
    spacing: '3',
    opacity: '100',
    ink: [255, 255, 255],
    accent: [255, 188, 115],
    multiline: true,
    ...spec.changes,
  };

  if (isPen) {
    Object.assign(patch, PENS[name as PenName]);
  }
  return patch;
}

export function buildPenPatch(name: PenName): Partial<StyleState> {
  return {
    ...PENS[name],
    style: 'D',
    font_label: HAND_FONT_LABEL,
    natural: true,
    write_on: true,
    motion: '书写',
    collection: '手写',
  };
}

function clampNumber(raw: string | number | undefined, fallback: number, low: number, high: number): number {
  const n = typeof raw === 'number' ? raw : parseFloat(String(raw ?? ''));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(high, Math.max(low, n));
}

/**
 * Port of style_bank.render_params(state).
 */
export function stateToRenderParams(state: StyleState): RenderParams {
  const style = state.style;
  const texture = state.texture;
  const font = findFontByLabel(state.font_label);
  const thick = THICKNESS[state.thickness] ?? THICKNESS.正常;
  const hand = HAND_STYLES[state.hand_style] ?? HAND_STYLES.自然;

  const params: RenderParams = {
    size: Math.round(clampNumber(state.size, style === 'D' ? 96 : 132, 8, 400)),
    x: clampNumber(state.pos_x, 0.5, 0, 1),
    y: clampNumber(state.pos_y, 0.83, 0, 1),
    vertical: Boolean(state.vertical),
    accent: [...state.accent] as RGB,
    color: [...state.ink] as RGB,
    rule: Boolean(state.rule),
    natural: Boolean(state.natural),
    glow: texture === '柔光',
    dry: texture === '干笔',
    grain: texture === '颗粒',
    gap: clampNumber(state.spacing, 1.5, 0, 35) / 100,
    shear: clampNumber(state.slant, 12, -30, 30) / 100,
    opacity: clampNumber(state.opacity, 94, 0, 100) / 100,
    edge: state.edge === '柔影' ? 'shadow' : state.edge === '描边' ? 'outline' : 'none',
    shade: hexToRgb(state.shade),
    write_on: Boolean(state.write_on),
    cross_join: Boolean(state.cross_join),
    write_dur: clampNumber(state.write_dur, 0.38, 0.05, 3600),
    enter_dur: clampNumber(state.enter_dur, 0, 0, 3600),
    exit_dur: clampNumber(state.exit_dur, 0.35, 0, 3600),
    layout: (state.arrangement as ArrangementMode) || '横排',
    angle: clampNumber(state.angle, -12, -45, 45),
    leading: clampNumber(state.leading, 123, 100, 220) / 100,
    keyword: state.keyword || '',
    out_motion: state.out_motion || '淡出',
    multiline: Boolean(state.multiline),
    weight: font.singleWeight ? 400 : thick.weight,
    bold: thick.bold,
    singleWeight: Boolean(font.singleWeight),
    thicknessName: state.thickness,
    handStyle: state.hand_style,
    scale_range: [...hand.scale_range] as [number, number],
    rot_range: [...hand.rot_range] as [number, number],
    fontFamily: font.cssFamily,
    fontLabel: font.label,
  };

  if (style === 'A' || style === 'B' || style === 'C') {
    delete params.angle;
  }
  if (style === 'M' || (style === 'D' && state.motion !== '书写')) {
    params.motion = state.motion;
  }
  return params;
}
