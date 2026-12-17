import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, FolderSearch, RotateCcw, Upload } from 'lucide-react';
import {
  EDGES,
  EXITS,
  getAllFontChoices,
  HAND_FONT_LABEL,
  HAND_STYLE_NAMES,
  LAYOUTS,
  MOTIONS,
  PEN_NAMES,
  PENS,
  STYLE_LABELS,
  TEXTURES,
  THICKNESS_NAMES,
  hexToRgb,
  rgbToHex,
  stateToRenderParams,
} from '../core/styleBank';
import { drawSegmentToCanvas } from '../core/renderer';
import type {
  EdgeMode,
  ExitMode,
  HandStyleName,
  KanjiVGMap,
  LayoutChoice,
  LineOverrideParams,
  MotionMode,
  PenName,
  StyleState,
  TextureMode,
  ThicknessName,
} from '../core/types';
import { CheckerIcon, ColorSwatch, SegmentedControl, StudioSwitch } from './StudioIcons';

export interface InspectorPanelProps {
  tab: 'style' | 'line';
  onTabChange: (tab: 'style' | 'line') => void;
  styleState: StyleState;
  onUpdateStyle: (patch: Partial<StyleState>) => void;
  onApplyPen: (pen: PenName) => void;
  onOpenGallery: () => void;
  activeLine: number;
  activeLineOverrides: LineOverrideParams;
  onApplyLineOverrides: (vals: { x: string; y: string; size: string }) => void;
  onResetLineOverrides: () => void;
  presetNames: string[];
  onSavePreset: (name: string) => void;
  onApplyPreset: (name: string) => void;
  logVisible: boolean;
  logs: string[];
  kanjiVG: KanjiVGMap | null;
  fontVersion: number;
  onImportFont: () => void;
  onUseSystemFontName: (name: string) => void;
  onScanLocalFonts: () => Promise<{ families: string[]; error?: string; autoMatched?: string }>;
  onReplayLine: () => void;
}

const PenMiniThumb: React.FC<{
  penName: PenName;
  active: boolean;
  kanjiVG: KanjiVGMap | null;
  fontVersion: number;
  onClick: () => void;
}> = ({ penName, active, kanjiVG, fontVersion, onClick }) => {
  const cvsRef = useRef<HTMLCanvasElement>(null);

  const [fontTick, setFontTick] = useState(0);

  useEffect(() => {
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => setFontTick((n) => n + 1));
    }
  }, []);

  useEffect(() => {
    const cvs = cvsRef.current;
    if (!cvs) return;
    const ctx = cvs.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, cvs.width, cvs.height);
    const pen = PENS[penName];
    const tmpState: StyleState = {
      style: 'D',
      collection: '手写',
      font_label: HAND_FONT_LABEL,
      size: '54',
      pos_x: '0.5',
      pos_y: '0.52',
      vertical: false,
      arrangement: '横排',
      angle: '-12',
      leading: '123',
      hand_style: pen.hand_style,
      cross_join: pen.cross_join,
      thickness: pen.thickness,
      rule: false,
      kana: true,
      write_on: true,
      write_dur: '0.38',
      enter_dur: '0.5',
      exit_dur: '0',
      overlap: '0.12',
      natural: true,
      texture: pen.texture,
      edge: '无',
      shade: '#0e121d',
      spacing: pen.spacing,
      slant: pen.slant,
      opacity: '94',
      motion: '书写',
      out_motion: '切出',
      keyword: '',
      multiline: false,
      ink: [230, 230, 236],
      accent: [171, 149, 255],
      offset: '0',
      lead: '0.15',
    };
    const rp = stateToRenderParams(tmpState);
    drawSegmentToCanvas(
      ctx,
      1.6,
      { t0: 0, dur: 3, text: 'あの夏', style: 'D', params: {}, _line: 1 },
      'D',
      rp,
      cvs.width,
      cvs.height,
      kanjiVG,
    );
  }, [penName, kanjiVG, fontTick, fontVersion]);

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`flex flex-1 flex-col items-center justify-center rounded-[2px] border py-1.5 transition-colors cursor-pointer ${
        active
          ? 'border-[#ab95ff] bg-[#332e47] text-[#ab95ff]'
          : 'border-[#393a45] bg-[#24252e] text-[#e6e6ec] hover:bg-[#343540]'
      }`}
    >
      <canvas ref={cvsRef} width={224} height={96} className="h-[34px] w-[80px]" />
      <span className="mt-0.5 text-[12px] font-medium">{penName}</span>
    </button>
  );
};

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  tab,
  onTabChange,
  styleState,
  onUpdateStyle,
  onApplyPen,
  onOpenGallery,
  activeLine,
  activeLineOverrides,
  onApplyLineOverrides,
  onResetLineOverrides,
  presetNames,
  onSavePreset,
  onApplyPreset,
  logVisible,
  logs,
  kanjiVG,
  fontVersion,
  onImportFont,
  onUseSystemFontName,
  onScanLocalFonts,
  onReplayLine,
}) => {
  const [posOpen, setPosOpen] = useState(false);
  const [fontOpen, setFontOpen] = useState(false);
  const [sysFontInput, setSysFontInput] = useState('');
  const [scannedFonts, setScannedFonts] = useState<string[]>([]);
  const [scanHint, setScanHint] = useState('');
  const [scanningFonts, setScanningFonts] = useState(false);
  const [presetInput, setPresetInput] = useState('');
  const [lineX, setLineX] = useState('');
  const [lineY, setLineY] = useState('');
  const [lineSize, setLineSize] = useState('');
  const fontMenuRef = useRef<HTMLDivElement>(null);
  const sysFontInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setLineX(activeLineOverrides.x !== undefined ? String(activeLineOverrides.x) : '');
    setLineY(activeLineOverrides.y !== undefined ? String(activeLineOverrides.y) : '');
    setLineSize(activeLineOverrides.size !== undefined ? String(activeLineOverrides.size) : '');
  }, [activeLine, activeLineOverrides.x, activeLineOverrides.y, activeLineOverrides.size]);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (fontMenuRef.current && !fontMenuRef.current.contains(e.target as Node)) {
        setFontOpen(false);
      }
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, []);

  const isHand = styleState.style === 'D';
  const isNew = styleState.style === 'D' || styleState.style === 'M';
  const isWriting = styleState.motion === '书写';
  const familyTitle = isHand
    ? '手写'
    : styleState.style === 'M'
      ? styleState.collection || '自定义'
      : '兼容模式';

  const currentLayout: LayoutChoice = styleState.vertical ? '竖排' : styleState.arrangement;

  const handleLayoutChange = (val: LayoutChoice) => {
    if (val === '竖排') {
      onUpdateStyle({ vertical: true, arrangement: '横排', multiline: true });
    } else {
      onUpdateStyle({ vertical: false, arrangement: val, multiline: true });
    }
  };

  const isPenActive = (penName: PenName) => {
    const p = PENS[penName];
    return (
      styleState.style === 'D' &&
      styleState.font_label === HAND_FONT_LABEL &&
      styleState.write_on &&
      styleState.natural &&
      styleState.thickness === p.thickness &&
      styleState.hand_style === p.hand_style &&
      styleState.texture === p.texture &&
      styleState.spacing === p.spacing &&
      styleState.slant === p.slant &&
      styleState.cross_join === p.cross_join
    );
  };

  const enterDisabled =
    !isNew || styleState.motion === '静态' || (isWriting && isHand && !styleState.write_on);
  const exitDisabled = isNew && styleState.out_motion === '切出';

  return (
    <aside className="flex h-full min-h-0 flex-col border-l border-[#393a45] bg-[#191a20]">
      {/* Tab bar: 样式 / 本句 */}
      <div className="flex h-[38px] shrink-0 items-stretch gap-5 border-b border-[#393a45] px-3 select-none">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'style'}
          onClick={() => onTabChange('style')}
          className={`relative flex items-center px-1 text-[13.5px] font-bold transition-colors cursor-pointer ${
            tab === 'style' ? 'text-[#ab95ff]' : 'text-[#acadbb] hover:text-[#e6e6ec]'
          }`}
        >
          样式
          {tab === 'style' && (
            <span className="absolute inset-x-0 bottom-0 h-[2.5px] bg-[#ab95ff]" />
          )}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'line'}
          onClick={() => onTabChange('line')}
          className={`relative flex items-center px-1 text-[13.5px] font-bold transition-colors cursor-pointer ${
            tab === 'line' ? 'text-[#ab95ff]' : 'text-[#acadbb] hover:text-[#e6e6ec]'
          }`}
        >
          本句
          {tab === 'line' && (
            <span className="absolute inset-x-0 bottom-0 h-[2.5px] bg-[#ab95ff]" />
          )}
        </button>
      </div>

      {/* Main inspector body */}
      <div className="min-h-0 flex-1 overflow-y-auto px-3.5 py-2.5">
        {tab === 'style' ? (
          <div className="space-y-2.5">
            {/* Family header + Style Gallery CTA */}
            <div className="flex items-center justify-between">
              <span
                data-testid="active-family-label"
                className="text-[14px] font-bold text-[#ab95ff]"
              >
                {familyTitle}
              </span>
              <button
                type="button"
                onClick={onOpenGallery}
                className="inline-flex items-center gap-1.5 rounded-[3px] px-2 py-1 text-[12.5px] text-[#e6e6ec] hover:bg-[#24252e] cursor-pointer"
              >
                <CheckerIcon className="h-3.5 w-3.5 text-[#e6e6ec]" />
                <span>风格库</span>
                <span className="font-mono text-[11px] text-[#acadbb]">Ctrl+G</span>
              </button>
            </div>

            {/* Pen preset cards (Style D) */}
            {isHand && (
              <div className="flex items-center gap-1.5" aria-label="手写笔迹预设">
                {PEN_NAMES.map((penName) => (
                  <PenMiniThumb
                    key={penName}
                    penName={penName}
                    active={isPenActive(penName)}
                    kanjiVG={kanjiVG}
                    fontVersion={fontVersion}
                    onClick={() => onApplyPen(penName)}
                  />
                ))}
              </div>
            )}

            {/* Legacy compat bar for A/B/C */}
            {!isNew && (
              <div className="flex items-center justify-between rounded-[2px] border border-[#393a45] bg-[#24252e]/60 px-2.5 py-1.5 text-[12.5px]">
                <span className="text-[#acadbb]">旧工程 · {STYLE_LABELS[styleState.style]}</span>
                <div className="flex items-center gap-2">
                  <ColorSwatch
                    hex={rgbToHex(styleState.accent)}
                    onChange={(hex) => onUpdateStyle({ accent: hexToRgb(hex) })}
                    ariaLabel="旧工程强调色"
                  />
                  <StudioSwitch
                    label="线"
                    checked={styleState.rule}
                    onChange={(rule) => onUpdateStyle({ rule })}
                  />
                </div>
              </div>
            )}

            {/* Font picker with live preview dropdown */}
            <div ref={fontMenuRef} className="relative flex items-center gap-2">
              <span className="w-[46px] shrink-0 text-[12.5px] text-[#acadbb]">字体</span>
              <button
                type="button"
                onClick={() => setFontOpen((v) => !v)}
                aria-label="选择字体"
                aria-expanded={fontOpen}
                className="flex min-w-0 flex-1 items-center justify-between rounded-[2px] border border-[#50515e] bg-[#24252e] px-2 py-1 text-left text-[12.5px] text-[#e6e6ec] hover:bg-[#343540] cursor-pointer"
              >
                <span className="truncate">{styleState.font_label}</span>
                <ChevronDown className="ml-1 h-3.5 w-3.5 shrink-0 text-[#acadbb]" />
              </button>

              {fontOpen && (
                <div
                  role="listbox"
                  aria-label="字体列表"
                  className="absolute right-0 top-full z-40 mt-1 max-h-[360px] w-[308px] overflow-y-auto rounded-[3px] border border-[#50515e] bg-[#24252e] py-1 shadow-2xl"
                >
                  {/* Top action row: Import .ttf/.otf or scan C:\Windows\Fonts */}
                  <div className="flex items-center gap-1 border-b border-[#393a45] px-2 py-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setFontOpen(false);
                        onImportFont();
                      }}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-[2px] border border-[#50515e] bg-[#1e1f27] px-2 py-1 text-[11.5px] font-medium text-[#ab95ff] hover:bg-[#343540] cursor-pointer"
                    >
                      <Upload className="h-3.5 w-3.5 shrink-0" />
                      <span>导入 .ttf/.otf</span>
                    </button>
                    <button
                      type="button"
                      disabled={scanningFonts}
                      onClick={async () => {
                        setScanningFonts(true);
                        setScanHint('');
                        const res = await onScanLocalFonts();
                        setScanningFonts(false);
                        if (res.families.length > 0) {
                          setScannedFonts(res.families);
                          setScanHint(
                            res.autoMatched
                              ? `已自动匹配原版字体：${res.autoMatched}`
                              : `已读取 ${res.families.length} 款本机字体，可输入关键词筛选`,
                          );
                        } else if (res.error) {
                          setScanHint(res.error);
                          sysFontInputRef.current?.focus();
                        }
                      }}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-[2px] border border-[#50515e] bg-[#1e1f27] px-2 py-1 text-[11.5px] font-medium text-[#e6e6ec] hover:bg-[#343540] cursor-pointer disabled:opacity-50"
                    >
                      <FolderSearch className="h-3.5 w-3.5 shrink-0 text-[#ab95ff]" />
                      <span>{scanningFonts ? '读取中…' : '读取本机字体'}</span>
                    </button>
                  </div>

                  {/* Direct Windows / macOS installed font name input (also filters scanned fonts) */}
                  <div className="border-b border-[#393a45] px-2 py-1.5">
                    <div className="flex items-center gap-1">
                      <input
                        ref={sysFontInputRef}
                        type="text"
                        value={sysFontInput}
                        onChange={(e) => setSysFontInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && sysFontInput.trim()) {
                            e.preventDefault();
                            onUseSystemFontName(sysFontInput.trim());
                            setSysFontInput('');
                            setFontOpen(false);
                          }
                        }}
                        placeholder="输入本机字体名 (如 しょかきさらり)"
                        aria-label="输入本机系统字体名"
                        className="min-w-0 flex-1 rounded-[2px] border border-[#50515e] bg-[#191a20] px-2 py-1 text-[11.5px] text-[#e6e6ec] placeholder-[#7f8090] focus:border-[#ab95ff] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!sysFontInput.trim()) return;
                          onUseSystemFontName(sysFontInput.trim());
                          setSysFontInput('');
                          setFontOpen(false);
                        }}
                        className="shrink-0 rounded-[2px] bg-[#655198] px-2 py-1 text-[11.5px] text-white hover:bg-[#7761b0] cursor-pointer"
                      >
                        应用
                      </button>
                    </div>
                    {scanHint && (
                      <p className="mt-1 text-[10.5px] leading-snug text-[#acadbb]">{scanHint}</p>
                    )}
                  </div>

                  {/* Scanned local OS fonts (when queryLocalFonts succeeds) */}
                  {scannedFonts.length > 0 && (
                    <div className="border-b border-[#393a45] py-1">
                      <div className="px-2.5 py-0.5 text-[10.5px] font-medium text-[#ab95ff]">
                        本机系统字体
                      </div>
                      {scannedFonts
                        .filter(
                          (fam) =>
                            !sysFontInput.trim() ||
                            fam.toLowerCase().includes(sysFontInput.trim().toLowerCase()),
                        )
                        .slice(0, 60)
                        .map((fam) => (
                          <button
                            key={`sys-${fam}`}
                            type="button"
                            onClick={() => {
                              onUseSystemFontName(fam);
                              setFontOpen(false);
                            }}
                            className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-[#e6e6ec] hover:bg-[#343540] cursor-pointer"
                          >
                            <span
                              className="shrink-0 text-[15px]"
                              style={{ fontFamily: `"${fam}", cursive`, fontWeight: 400 }}
                            >
                              あの夏へ
                            </span>
                            <span className="truncate text-[11.5px] text-[#acadbb]">{fam}</span>
                          </button>
                        ))}
                    </div>
                  )}

                  {getAllFontChoices().map((f) => {
                    const selected = f.label === styleState.font_label;
                    return (
                      <button
                        key={f.label}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        onClick={() => {
                          onUpdateStyle({ font_label: f.label });
                          setFontOpen(false);
                        }}
                        className={`flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left cursor-pointer ${
                          selected
                            ? 'bg-[#655198] text-white'
                            : 'text-[#e6e6ec] hover:bg-[#343540]'
                        }`}
                      >
                        <span
                          className="shrink-0 text-[16px]"
                          style={{ fontFamily: f.cssFamily, fontWeight: 400 }}
                        >
                          あの夏へ
                        </span>
                        <span className="truncate text-[11.5px] text-[#acadbb]">{f.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Size + Ink color */}
            <div className="flex items-center gap-2">
              <label htmlFor="style-size-input" className="w-[46px] shrink-0 text-[12.5px] text-[#acadbb]">
                字号
              </label>
              <input
                id="style-size-input"
                type="number"
                min={8}
                max={400}
                value={styleState.size}
                onChange={(e) => onUpdateStyle({ size: e.target.value })}
                className="w-[74px] rounded-[2px] border border-[#50515e] bg-[#24252e] px-2 py-1 font-mono text-[12.5px] text-[#e6e6ec] focus:border-[#ab95ff] focus:outline-none"
              />
              <span className="text-[12px] text-[#acadbb]">px</span>
              <span className="ml-auto text-[12.5px] text-[#acadbb]">颜色</span>
              <ColorSwatch
                hex={rgbToHex(styleState.ink)}
                onChange={(hex) => onUpdateStyle({ ink: hexToRgb(hex) })}
                ariaLabel="字幕颜色"
              />
            </div>

            {/* Thickness */}
            <div className="flex items-center gap-2">
              <span className="w-[46px] shrink-0 text-[12.5px] text-[#acadbb]">粗细</span>
              <SegmentedControl<ThicknessName>
                options={THICKNESS_NAMES}
                value={styleState.thickness}
                onChange={(thickness) => onUpdateStyle({ thickness })}
                ariaLabel="笔画粗细"
              />
            </div>

            <hr className="border-[#393a45]" />

            {/* Layout */}
            <div className="flex items-center gap-2">
              <span className="w-[46px] shrink-0 text-[12.5px] text-[#acadbb]">排版</span>
              <SegmentedControl<LayoutChoice>
                options={LAYOUTS}
                value={currentLayout}
                onChange={handleLayoutChange}
                ariaLabel="排版方向"
              />
            </div>

            {/* Tilt angle when 斜排 */}
            {!styleState.vertical && styleState.arrangement === '斜排' && (
              <div className="flex items-center gap-2">
                <label htmlFor="style-angle-input" className="w-[46px] shrink-0 text-[12.5px] text-[#acadbb]">
                  角度 °
                </label>
                <input
                  id="style-angle-input"
                  type="number"
                  min={-45}
                  max={45}
                  value={styleState.angle}
                  onChange={(e) => onUpdateStyle({ angle: e.target.value })}
                  className="flex-1 rounded-[2px] border border-[#50515e] bg-[#24252e] px-2 py-1 font-mono text-[12.5px] text-[#e6e6ec] focus:border-[#ab95ff] focus:outline-none"
                />
              </div>
            )}

            {/* Motion & Exit */}
            <div className="flex items-center gap-2">
              <label htmlFor="style-motion-select" className="w-[46px] shrink-0 text-[12.5px] text-[#acadbb]">
                入场
              </label>
              <select
                id="style-motion-select"
                disabled={!isNew}
                value={styleState.motion}
                onChange={(e) =>
                  onUpdateStyle({ motion: e.target.value as MotionMode, write_on: true })
                }
                className="min-w-0 flex-1 rounded-[2px] border border-[#50515e] bg-[#24252e] px-1.5 py-1 text-[12.5px] text-[#e6e6ec] focus:border-[#ab95ff] focus:outline-none disabled:opacity-45 cursor-pointer"
              >
                {MOTIONS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
              <label htmlFor="style-exit-select" className="shrink-0 text-[12.5px] text-[#acadbb]">
                退场
              </label>
              <select
                id="style-exit-select"
                disabled={!isNew}
                value={styleState.out_motion}
                onChange={(e) => onUpdateStyle({ out_motion: e.target.value as ExitMode })}
                className="min-w-0 flex-1 rounded-[2px] border border-[#50515e] bg-[#24252e] px-1.5 py-1 text-[12.5px] text-[#e6e6ec] focus:border-[#ab95ff] focus:outline-none disabled:opacity-45 cursor-pointer"
              >
                {EXITS.map((ex) => (
                  <option key={ex} value={ex}>
                    {ex}
                  </option>
                ))}
              </select>
            </div>

            {/* Handwriting-specific controls */}
            {isHand && (
              <div className="space-y-2 pt-0.5">
                <div className="flex items-center gap-2">
                  <span className="w-[56px] shrink-0 text-[12.5px] text-[#acadbb]">手写幅度</span>
                  <SegmentedControl<HandStyleName>
                    options={HAND_STYLE_NAMES}
                    value={styleState.hand_style}
                    onChange={(hand_style) => onUpdateStyle({ hand_style })}
                    ariaLabel="手写幅度"
                  />
                </div>
                <div className="flex items-center justify-between">
                  {isWriting ? (
                    <StudioSwitch
                      label="逐笔"
                      checked={styleState.write_on}
                      onChange={(write_on) => onUpdateStyle({ write_on })}
                    />
                  ) : (
                    <span />
                  )}
                  <StudioSwitch
                    label="跨字连笔"
                    checked={styleState.cross_join}
                    onChange={(cross_join) => onUpdateStyle({ cross_join })}
                  />
                </div>
              </div>
            )}

            {/* Natural rhythm switch + Replay stroke animation */}
            {isNew && isWriting && (!isHand || styleState.write_on) && (
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-[12.5px] text-[#acadbb]">自然运笔</span>
                  <button
                    type="button"
                    onClick={onReplayLine}
                    title="从头播放本句逐笔书写动画"
                    className="inline-flex items-center gap-1 rounded-[2px] border border-[#393a45] bg-[#24252e] px-1.5 py-0.5 text-[11px] text-[#ab95ff] hover:bg-[#343540] cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>重播书写</span>
                  </button>
                </div>
                <StudioSwitch
                  ariaLabel="自然运笔"
                  checked={styleState.natural}
                  onChange={(natural) => onUpdateStyle({ natural })}
                />
              </div>
            )}

            {/* Texture */}
            <div className="flex items-center gap-2">
              <span className="w-[46px] shrink-0 text-[12.5px] text-[#acadbb]">质感</span>
              <SegmentedControl<TextureMode>
                options={TEXTURES}
                value={styleState.texture}
                onChange={(texture) => onUpdateStyle({ texture })}
                ariaLabel="笔迹质感"
              />
            </div>

            {/* Edge swatch + mode */}
            <div className="flex items-center gap-2">
              <span className="w-[46px] shrink-0 text-[12.5px] text-[#acadbb]">边缘</span>
              <ColorSwatch
                hex={styleState.shade}
                onChange={(shade) => onUpdateStyle({ shade })}
                ariaLabel="边缘底色"
              />
              <SegmentedControl<EdgeMode>
                options={EDGES}
                value={styleState.edge}
                onChange={(edge) => onUpdateStyle({ edge })}
                ariaLabel="边缘样式"
              />
            </div>

            {/* Enter & Exit durations */}
            <div className="flex items-center gap-2">
              <label htmlFor="enter-dur-input" className="w-[46px] shrink-0 text-[12.5px] text-[#acadbb]">
                入场 秒
              </label>
              <input
                id="enter-dur-input"
                type="number"
                step="0.05"
                min={0}
                max={60}
                disabled={enterDisabled}
                value={styleState.enter_dur}
                onChange={(e) => onUpdateStyle({ enter_dur: e.target.value })}
                className="w-0 min-w-0 flex-1 rounded-[2px] border border-[#50515e] bg-[#24252e] px-2 py-1 font-mono text-[12.5px] text-[#e6e6ec] focus:border-[#ab95ff] focus:outline-none disabled:opacity-45"
              />
              <label htmlFor="exit-dur-input" className="shrink-0 text-[12.5px] text-[#acadbb]">
                退场
              </label>
              <input
                id="exit-dur-input"
                type="number"
                step="0.05"
                min={0}
                max={60}
                disabled={exitDisabled}
                value={styleState.exit_dur}
                onChange={(e) => onUpdateStyle({ exit_dur: e.target.value })}
                className="w-0 min-w-0 flex-1 rounded-[2px] border border-[#50515e] bg-[#24252e] px-2 py-1 font-mono text-[12.5px] text-[#e6e6ec] focus:border-[#ab95ff] focus:outline-none disabled:opacity-45"
              />
            </div>

            {/* Highlight keyword + accent swatch */}
            <div className="flex items-center gap-2">
              <label htmlFor="keyword-input" className="w-[46px] shrink-0 text-[12.5px] text-[#acadbb]">
                强调词
              </label>
              <input
                id="keyword-input"
                type="text"
                value={styleState.keyword}
                onChange={(e) => onUpdateStyle({ keyword: e.target.value })}
                placeholder="如 青空"
                className="min-w-0 flex-1 rounded-[2px] border border-[#50515e] bg-[#24252e] px-2 py-1 text-[12.5px] text-[#e6e6ec] placeholder-[#5f5f6d] focus:border-[#ab95ff] focus:outline-none"
              />
              <ColorSwatch
                hex={rgbToHex(styleState.accent)}
                onChange={(hex) => onUpdateStyle({ accent: hexToRgb(hex) })}
                ariaLabel="强调色"
              />
            </div>

            <hr className="border-[#393a45]" />

            {/* Collapsible Position & Typography section */}
            <div>
              <button
                type="button"
                onClick={() => setPosOpen((v) => !v)}
                aria-expanded={posOpen}
                className="flex w-full items-center gap-1.5 py-1 text-left text-[13px] text-[#e6e6ec] hover:text-white cursor-pointer"
              >
                {posOpen ? (
                  <ChevronDown className="h-3.5 w-3.5 text-[#acadbb]" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 text-[#acadbb]" />
                )}
                <span>位置与排版</span>
              </button>

              {posOpen && (
                <div className="mt-2 space-y-2">
                  {/* Vertical Y slider */}
                  <div className="flex items-center gap-2">
                    <label htmlFor="pos-y-range" className="w-[42px] shrink-0 text-[12.5px] text-[#acadbb]">
                      纵向
                    </label>
                    <input
                      id="pos-y-range"
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={Number.isFinite(parseFloat(styleState.pos_y)) ? parseFloat(styleState.pos_y) : 0.83}
                      onChange={(e) => onUpdateStyle({ pos_y: Number(e.target.value).toFixed(2) })}
                      className="studio-range min-w-0 flex-1"
                    />
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      max={1}
                      aria-label="纵向数值"
                      value={styleState.pos_y}
                      onChange={(e) => onUpdateStyle({ pos_y: e.target.value })}
                      className="w-[56px] rounded-[2px] border border-[#50515e] bg-[#24252e] px-1.5 py-0.5 font-mono text-[12px] text-[#e6e6ec]"
                    />
                  </div>

                  {/* Horizontal X + Leading % */}
                  <div className="flex items-center gap-2">
                    <label htmlFor="pos-x-input" className="w-[42px] shrink-0 text-[12.5px] text-[#acadbb]">
                      横向
                    </label>
                    <input
                      id="pos-x-input"
                      type="number"
                      step="0.01"
                      min={0}
                      max={1}
                      value={styleState.pos_x}
                      onChange={(e) => onUpdateStyle({ pos_x: e.target.value })}
                      className="w-0 min-w-0 flex-1 rounded-[2px] border border-[#50515e] bg-[#24252e] px-1.5 py-1 font-mono text-[12px] text-[#e6e6ec]"
                    />
                    <label htmlFor="leading-input" className="shrink-0 text-[12px] text-[#acadbb]">
                      行距 %
                    </label>
                    <input
                      id="leading-input"
                      type="number"
                      min={100}
                      max={220}
                      value={styleState.leading}
                      onChange={(e) => onUpdateStyle({ leading: e.target.value })}
                      className="w-0 min-w-0 flex-1 rounded-[2px] border border-[#50515e] bg-[#24252e] px-1.5 py-1 font-mono text-[12px] text-[#e6e6ec]"
                    />
                  </div>

                  {/* Spacing % + Slant % */}
                  <div className="flex items-center gap-2">
                    <label htmlFor="spacing-input" className="w-[42px] shrink-0 text-[12.5px] text-[#acadbb]">
                      字距 %
                    </label>
                    <input
                      id="spacing-input"
                      type="number"
                      step="0.5"
                      min={0}
                      max={35}
                      value={styleState.spacing}
                      onChange={(e) => onUpdateStyle({ spacing: e.target.value })}
                      className="w-0 min-w-0 flex-1 rounded-[2px] border border-[#50515e] bg-[#24252e] px-1.5 py-1 font-mono text-[12px] text-[#e6e6ec]"
                    />
                    <label htmlFor="slant-input" className="shrink-0 text-[12px] text-[#acadbb]">
                      倾斜 %
                    </label>
                    <input
                      id="slant-input"
                      type="number"
                      min={-30}
                      max={30}
                      value={styleState.slant}
                      onChange={(e) => onUpdateStyle({ slant: e.target.value })}
                      className="w-0 min-w-0 flex-1 rounded-[2px] border border-[#50515e] bg-[#24252e] px-1.5 py-1 font-mono text-[12px] text-[#e6e6ec]"
                    />
                  </div>

                  {/* Opacity % */}
                  <div className="flex items-center gap-2">
                    <label htmlFor="opacity-input" className="w-[72px] shrink-0 text-[12.5px] text-[#acadbb]">
                      不透明度 %
                    </label>
                    <input
                      id="opacity-input"
                      type="number"
                      min={0}
                      max={100}
                      value={styleState.opacity}
                      onChange={(e) => onUpdateStyle({ opacity: e.target.value })}
                      className="flex-1 rounded-[2px] border border-[#50515e] bg-[#24252e] px-1.5 py-1 font-mono text-[12px] text-[#e6e6ec]"
                    />
                  </div>

                  {/* Kana fallback */}
                  <div className="flex items-center justify-between pt-0.5">
                    <span className="text-[12.5px] text-[#acadbb]">日文缺字转假名</span>
                    <StudioSwitch
                      ariaLabel="日文缺字转假名"
                      checked={styleState.kana}
                      onChange={(kana) => onUpdateStyle({ kana })}
                    />
                  </div>

                  {/* Overlap + Write Dur */}
                  <div className="flex items-center gap-2">
                    <label htmlFor="overlap-input" className="w-[54px] shrink-0 text-[12px] text-[#acadbb]">
                      重叠 (秒)
                    </label>
                    <input
                      id="overlap-input"
                      type="number"
                      step="0.05"
                      min={0}
                      max={5}
                      value={styleState.overlap}
                      onChange={(e) => onUpdateStyle({ overlap: e.target.value })}
                      className="w-0 min-w-0 flex-1 rounded-[2px] border border-[#50515e] bg-[#24252e] px-1.5 py-1 font-mono text-[12px] text-[#e6e6ec]"
                    />
                    <label htmlFor="writedur-input" className="shrink-0 text-[12px] text-[#acadbb]">
                      每字
                    </label>
                    <input
                      id="writedur-input"
                      type="number"
                      step="0.05"
                      min={0.05}
                      max={10}
                      value={styleState.write_dur}
                      onChange={(e) => onUpdateStyle({ write_dur: e.target.value })}
                      className="w-0 min-w-0 flex-1 rounded-[2px] border border-[#50515e] bg-[#24252e] px-1.5 py-1 font-mono text-[12px] text-[#e6e6ec]"
                    />
                  </div>
                  <p className="text-[11.5px] text-[#5f5f6d]">书写入场设为 0 时按每字秒数计时。</p>
                </div>
              )}
            </div>

            <hr className="border-[#393a45]" />

            {/* User Presets */}
            <div className="flex items-center gap-1.5">
              <span className="w-[34px] shrink-0 text-[12.5px] text-[#acadbb]">预设</span>
              <input
                type="text"
                list="studio-user-presets"
                value={presetInput}
                onChange={(e) => {
                  const v = e.target.value;
                  setPresetInput(v);
                  if (presetNames.includes(v)) {
                    onApplyPreset(v);
                  }
                }}
                placeholder="输入名称或选择"
                aria-label="样式预设名称"
                className="min-w-0 flex-1 rounded-[2px] border border-[#50515e] bg-[#24252e] px-2 py-1 text-[12.5px] text-[#e6e6ec] placeholder-[#5f5f6d] focus:border-[#ab95ff] focus:outline-none"
              />
              <datalist id="studio-user-presets">
                {presetNames.map((n) => (
                  <option key={n} value={n} />
                ))}
              </datalist>
              <button
                type="button"
                onClick={() => onSavePreset(presetInput)}
                className="shrink-0 rounded-[2px] bg-[#24252e] px-2.5 py-1 text-[12px] text-[#e6e6ec] hover:bg-[#343540] cursor-pointer"
              >
                存为预设
              </button>
            </div>
          </div>
        ) : (
          /* Per-line overrides tab (本句) */
          <div className="space-y-3.5 pt-1">
            <div className="text-[13px] font-medium text-[#ab95ff]">
              第 {activeLine} 行 · 留空跟随全局
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="line-x-input" className="text-[12.5px] text-[#e6e6ec]">
                  横向位置 0 – 1
                </label>
                <input
                  id="line-x-input"
                  type="text"
                  value={lineX}
                  onChange={(e) => setLineX(e.target.value)}
                  onKeyDown={(e) =>
                    e.key === 'Enter' &&
                    onApplyLineOverrides({ x: lineX, y: lineY, size: lineSize })
                  }
                  placeholder="全局"
                  className="w-[100px] rounded-[2px] border border-[#50515e] bg-[#24252e] px-2 py-1 font-mono text-[12.5px] text-[#e6e6ec] placeholder-[#5f5f6d] focus:border-[#ab95ff] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <label htmlFor="line-y-input" className="text-[12.5px] text-[#e6e6ec]">
                  纵向位置 0 – 1
                </label>
                <input
                  id="line-y-input"
                  type="text"
                  value={lineY}
                  onChange={(e) => setLineY(e.target.value)}
                  onKeyDown={(e) =>
                    e.key === 'Enter' &&
                    onApplyLineOverrides({ x: lineX, y: lineY, size: lineSize })
                  }
                  placeholder="全局"
                  className="w-[100px] rounded-[2px] border border-[#50515e] bg-[#24252e] px-2 py-1 font-mono text-[12.5px] text-[#e6e6ec] placeholder-[#5f5f6d] focus:border-[#ab95ff] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <label htmlFor="line-size-input" className="text-[12.5px] text-[#e6e6ec]">
                  字号 8 – 400 px
                </label>
                <input
                  id="line-size-input"
                  type="text"
                  value={lineSize}
                  onChange={(e) => setLineSize(e.target.value)}
                  onKeyDown={(e) =>
                    e.key === 'Enter' &&
                    onApplyLineOverrides({ x: lineX, y: lineY, size: lineSize })
                  }
                  placeholder="全局"
                  className="w-[100px] rounded-[2px] border border-[#50515e] bg-[#24252e] px-2 py-1 font-mono text-[12.5px] text-[#e6e6ec] placeholder-[#5f5f6d] focus:border-[#ab95ff] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => onApplyLineOverrides({ x: lineX, y: lineY, size: lineSize })}
                className="rounded-[3px] bg-[#ab95ff] px-3.5 py-1.5 text-[12.5px] font-bold text-[#161320] hover:bg-[#9b82ff] cursor-pointer"
              >
                应用到本句
              </button>
              <button
                type="button"
                onClick={() => {
                  setLineX('');
                  setLineY('');
                  setLineSize('');
                  onResetLineOverrides();
                }}
                className="rounded-[3px] bg-[#24252e] px-3 py-1.5 text-[12.5px] text-[#e6e6ec] hover:bg-[#343540] cursor-pointer"
              >
                恢复全局
              </button>
            </div>

            <p className="text-[12px] leading-relaxed text-[#acadbb]">
              也可以暂停后，直接在预览里拖动字幕。
            </p>
          </div>
        )}
      </div>

      {/* Optional collapsible log panel */}
      {logVisible && (
        <div className="h-[88px] shrink-0 overflow-y-auto border-t border-[#393a45] bg-[#101116] px-2.5 py-1.5 font-mono text-[11.5px] text-[#acadbb]">
          {logs.map((entry, idx) => (
            <div key={idx} className="leading-snug">
              {entry}
            </div>
          ))}
        </div>
      )}
    </aside>
  );
};
