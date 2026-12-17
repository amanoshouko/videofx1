export type StyleCode = 'A' | 'B' | 'C' | 'D' | 'M';
export type LayoutChoice = '横排' | '竖排' | '斜排' | '自由';
export type ArrangementMode = '横排' | '斜排' | '自由';
export type MotionMode = '静态' | '淡入' | '逐字' | '书写' | '滑入' | '弹入' | '光尘';
export type ExitMode = '淡出' | '墨散' | '切出';
export type TextureMode = '清墨' | '干笔' | '柔光' | '颗粒';
export type EdgeMode = '无' | '柔影' | '描边';
export type ThicknessName = '很细' | '细' | '正常' | '粗' | '很粗';
export type HandStyleName = '含蓄' | '自然' | '张扬';
export type PenName = '日记' | '夏日' | '情绪';
export type CollectionFamily = '手写' | '电影' | '极简' | '设计排版' | '动态文字' | '氛围' | '常规字幕';

export type RGB = [number, number, number];

export interface FontChoice {
  label: string;
  file: string | null;
  cssFamily: string;
  category: 'hand' | 'serif' | 'sans' | 'display';
  singleWeight?: boolean;
  isCustom?: boolean;
}

export interface StyleState {
  style: StyleCode;
  collection: string;
  font_label: string;
  size: string;
  pos_x: string;
  pos_y: string;
  vertical: boolean;
  arrangement: ArrangementMode;
  angle: string;
  leading: string;
  hand_style: HandStyleName;
  cross_join: boolean;
  thickness: ThicknessName;
  rule: boolean;
  kana: boolean;
  write_on: boolean;
  write_dur: string;
  enter_dur: string;
  exit_dur: string;
  overlap: string;
  natural: boolean;
  texture: TextureMode;
  edge: EdgeMode;
  shade: string;
  spacing: string;
  slant: string;
  opacity: string;
  motion: MotionMode;
  out_motion: ExitMode;
  keyword: string;
  multiline: boolean;
  ink: RGB;
  accent: RGB;
  offset: string;
  lead: string;
}

export interface RenderParams {
  size: number;
  x: number;
  y: number;
  vertical: boolean;
  accent: RGB;
  color: RGB;
  rule: boolean;
  natural: boolean;
  glow: boolean;
  dry: boolean;
  grain: boolean;
  gap: number;
  shear: number;
  opacity: number;
  edge: 'none' | 'shadow' | 'outline';
  shade: RGB;
  write_on: boolean;
  cross_join: boolean;
  write_dur: number;
  enter_dur: number;
  exit_dur: number;
  layout: ArrangementMode;
  angle?: number;
  leading: number;
  keyword: string;
  out_motion: ExitMode;
  multiline: boolean;
  motion?: MotionMode;
  weight: number;
  bold: number;
  singleWeight: boolean;
  thicknessName: ThicknessName;
  handStyle: HandStyleName;
  scale_range: [number, number];
  rot_range: [number, number];
  fontFamily: string;
  fontLabel: string;
}

export interface LineOverrideParams {
  x?: number;
  y?: number;
  size?: number;
}

export interface LyricRow {
  line: number; // 1-based line number in raw lyrics
  t0: number | null;
  text: string;
  suffix: string;
  style: StyleCode | null;
  params: LineOverrideParams;
  errors: string[];
}

export interface Segment {
  t0: number;
  dur: number;
  text: string;
  style: StyleCode | null;
  params: LineOverrideParams;
  _line: number;
}

export interface OutputSettings {
  name: string;
  out_dir: string;
  fmt_prores: boolean;
  fmt_webm: boolean;
  fmt_png: boolean;
  fmt_preview: boolean;
  fmt_burned: boolean;
}

export interface MediaInfo {
  w: number;
  h: number;
  fps: number;
  dur: number;
  name: string;
  isDemo: boolean;
}

export interface ProjectSnapshot {
  lyrics: string;
  params: StyleState;
}

export interface ProjectFileData {
  format: 'subtitle-studio/1';
  lyrics: string;
  params: StyleState;
  video: string;
  output: OutputSettings;
}

export type StrokePoint = [number, number];
export type StrokePath = StrokePoint[];
export type KanjiVGMap = Record<string, StrokePath[]>;
