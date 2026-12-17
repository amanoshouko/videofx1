import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ExportModal } from './components/ExportModal';
import { GalleryModal } from './components/GalleryModal';
import { HelpModal } from './components/HelpModal';
import { InspectorPanel } from './components/InspectorPanel';
import { LyricsPanel } from './components/LyricsPanel';
import { PreviewStage } from './components/PreviewStage';
import { TimelinePanel } from './components/TimelinePanel';
import { TopBar } from './components/TopBar';
import { decodeAudioPeaksFromFile, generateDemoWaveform } from './core/demoWaveform';
import { triggerDownload } from './core/exportEngine';
import { loadAllStoredFonts, saveStoredFont } from './core/fontStore';
import { clearGlyphStrokeCache } from './core/glyphStrokeEngine';
import { loadKanjiVG } from './core/kanjiVG';
import {
  checkOverrun,
  detectOnset,
  fmtMmss,
  parseLyrics,
  setLineTimeInLyrics,
  splitLyricLineAtTime,
  updateLineOverrides,
} from './core/lyrics';
import {
  buildCollectionPatch,
  buildPenPatch,
  DEFAULT_OUTPUT_SETTINGS,
  DEFAULT_SAMPLE_LYRICS,
  DEFAULT_STYLE_STATE,
  HAND_FONT_LABEL,
  registerCustomFont,
  registerSystemFont,
  stateToRenderParams,
} from './core/styleBank';
import type {
  KanjiVGMap,
  MediaInfo,
  OutputSettings,
  PenName,
  ProjectFileData,
  ProjectSnapshot,
  StyleState,
} from './core/types';

const PRESETS_STORAGE_KEY = 'video-subtitle-fx:presets:v1';
const SYSTEM_FONTS_STORAGE_KEY = 'video-subtitle-fx:system-fonts:v1';

interface BrowserLocalFontData {
  family: string;
  fullName: string;
  postscriptName: string;
  style: string;
  blob?: () => Promise<Blob>;
}

function loadStoredSystemFontNames(): string[] {
  try {
    const raw = localStorage.getItem(SYSTEM_FONTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function loadStoredPresets(): Record<string, StyleState> {
  try {
    const raw = localStorage.getItem(PRESETS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function App() {
  // Core editable document state
  const [lyrics, setLyrics] = useState<string>(DEFAULT_SAMPLE_LYRICS);
  const [styleState, setStyleState] = useState<StyleState>(DEFAULT_STYLE_STATE);
  const [output, setOutput] = useState<OutputSettings>(DEFAULT_OUTPUT_SETTINGS);
  const [projectName, setProjectName] = useState<string>('demo_project.json');

  // Undo / Redo history (up to 80 steps)
  const [undoStack, setUndoStack] = useState<ProjectSnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<ProjectSnapshot[]>([]);

  // Media & waveform state
  const [mediaInfo, setMediaInfo] = useState<MediaInfo>({
    w: 1280,
    h: 720,
    fps: 25,
    dur: 20.0,
    name: 'summer_demo.mp4',
    isDemo: true,
  });
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [wave, setWave] = useState<Float32Array | null>(() =>
    generateDemoWaveform(20.0, [1.08, 3.2, 6.1, 9.6, 12.4, 15.1]),
  );
  const [waveMessage, setWaveMessage] = useState<string>('选择视频后显示波形');

  // KanjiVG stroke order map
  const [kanjiVG, setKanjiVG] = useState<KanjiVGMap | null>(null);

  // UI view state
  const [leftTab, setLeftTab] = useState<'rows' | 'raw'>('rows');
  const [rightTab, setRightTab] = useState<'style' | 'line'>('style');
  const [activeLine, setActiveLine] = useState<number>(5); // points at "[00:03.20] 青空の下、君を待った"
  const [playhead, setPlayhead] = useState<number>(4.26);
  const playheadRef = useRef<number>(4.26);
  playheadRef.current = playhead;
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [muted, setMuted] = useState<boolean>(false);
  const [checker, setChecker] = useState<boolean>(false);
  const [loopLine, setLoopLine] = useState<boolean>(false);
  const [focusView, setFocusView] = useState<boolean>(false);
  const [zoomView, setZoomView] = useState<string>('适应');
  const [snap, setSnap] = useState<boolean>(false);
  const [searchOpen, setSearchOpen] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [beatPanelOpen, setBeatPanelOpen] = useState<boolean>(false);
  const [beatActive, setBeatActive] = useState<boolean>(false);
  const [beatStatusText, setBeatStatusText] = useState<string>('');
  const [beatHistory, setBeatHistory] = useState<Array<{ line: number; prev: string }>>([]);
  const [logVisible, setLogVisible] = useState<boolean>(false);
  const [logs, setLogs] = useState<string[]>(['工作台已就绪 · F1 查看快捷键 · Ctrl+G 风格库']);
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [renderTick, setRenderTick] = useState<number>(0);
  const [fontVersion, setFontVersion] = useState<number>(0);

  // Modals
  const [galleryOpen, setGalleryOpen] = useState<boolean>(false);
  const [exportOpen, setExportOpen] = useState<boolean>(false);
  const [helpOpen, setHelpOpen] = useState<boolean>(false);

  // User presets
  const [presets, setPresets] = useState<Record<string, StyleState>>(loadStoredPresets);

  // Hidden file inputs
  const videoInputRef = useRef<HTMLInputElement>(null);
  const projectInputRef = useRef<HTMLInputElement>(null);
  const lyricsInputRef = useRef<HTMLInputElement>(null);
  const fontInputRef = useRef<HTMLInputElement>(null);

  const pushLog = useCallback((msg: string) => {
    const stamp = new Date().toLocaleTimeString('zh-CN', { hour12: false });
    setLogs((prev) => [...prev.slice(-80), `[${stamp}] ${msg}`]);
    setStatusMessage(msg);
  }, []);

  // Load KanjiVG 6,697-char stroke-order data once
  useEffect(() => {
    let alive = true;
    loadKanjiVG().then((map) => {
      if (alive && map) {
        setKanjiVG(map);
        setRenderTick((n) => n + 1);
      }
    });
    return () => {
      alive = false;
    };
  }, []);

  // Refresh canvas & invalidate glyph cache whenever bundled, persisted, or web fonts finish loading
  useEffect(() => {
    let alive = true;
    const onFontsReady = () => {
      if (!alive) return;
      clearGlyphStrokeCache();
      setFontVersion((v) => v + 1);
      setRenderTick((n) => n + 1);
    };
    if (document.fonts) {
      document.fonts.ready.then(onFontsReady);
      document.fonts.addEventListener?.('loadingdone', onFontsReady);
      document.fonts.load?.('400 48px "KouzanBrush"').then(onFontsReady).catch(() => {});
    }

    // Restore saved Windows/macOS system font names
    const savedNames = loadStoredSystemFontNames();
    if (savedNames.length > 0) {
      for (const name of savedNames) {
        registerSystemFont(name);
      }
      onFontsReady();
    }

    // Restore any locally imported fonts (such as ShokakiSarari.ttf) saved in IndexedDB
    loadAllStoredFonts().then(async (records) => {
      if (!alive || records.length === 0) return;
      let loadedAny = false;
      for (const rec of records) {
        try {
          const face = new FontFace(rec.familyName, rec.buffer.slice(0));
          await face.load();
          document.fonts.add(face);
          if (!rec.isShokaki) {
            registerCustomFont(rec.label, rec.familyName, rec.fileName);
          }
          loadedAny = true;
        } catch {
          // ignore malformed stored font
        }
      }
      if (alive && loadedAny) {
        onFontsReady();
      }
    });

    return () => {
      alive = false;
      document.fonts?.removeEventListener?.('loadingdone', onFontsReady);
    };
  }, []);

  // Parse lyrics into rows and timed segments
  const offsetNum = useMemo(() => {
    const v = parseFloat(styleState.offset);
    return Number.isFinite(v) ? v : 0;
  }, [styleState.offset]);

  const overlapNum = useMemo(() => {
    const v = parseFloat(styleState.overlap);
    return Number.isFinite(v) ? Math.max(0, v) : 0.12;
  }, [styleState.overlap]);

  const { segs, errors: lyricErrors, rows } = useMemo(
    () => parseLyrics(lyrics, { overlap: overlapNum, offset: offsetNum }),
    [lyrics, overlapNum, offsetNum],
  );

  const renderParams = useMemo(() => stateToRenderParams(styleState), [styleState, fontVersion]);

  const totalDuration = useMemo(() => {
    const maxSeg = segs.reduce((acc, s) => Math.max(acc, s.t0 + s.dur), 0);
    return Math.max(mediaInfo.dur, maxSeg, 5);
  }, [mediaInfo.dur, segs]);

  const activeSegIndex = useMemo(
    () => segs.findIndex((s) => s._line === activeLine),
    [segs, activeLine],
  );

  const activeRow = useMemo(
    () => rows.find((r) => r.line === activeLine) ?? null,
    [rows, activeLine],
  );

  // Snapshot helper for undo/redo
  const commitSnapshot = useCallback(
    (nextLyrics: string, nextStyle: StyleState) => {
      setUndoStack((prev) => [...prev.slice(-79), { lyrics, params: styleState }]);
      setRedoStack([]);
      setLyrics(nextLyrics);
      setStyleState(nextStyle);
    },
    [lyrics, styleState],
  );

  const handleUpdateStyle = useCallback(
    (patch: Partial<StyleState>) => {
      const next = { ...styleState, ...patch };
      commitSnapshot(lyrics, next);
      // If user turns on 逐笔 while paused past the end of writing, jump to mid-stroke so the effect is visible immediately
      if (patch.write_on === true && !isPlaying) {
        const seg = segs.find((s) => s._line === activeLine);
        if (seg) {
          const rawEnter = parseFloat(next.enter_dur);
          const wDur = parseFloat(next.write_dur) || 0.42;
          const enter =
            Number.isFinite(rawEnter) && rawEnter > 0
              ? rawEnter
              : Math.min(seg.dur * 0.9, Math.max(0.45, seg.text.replace(/\n/g, '').length * wDur * 0.72));
          if (playhead >= seg.t0 + enter * 0.94 || playhead < seg.t0) {
            const nextT = Number((seg.t0 + Math.min(seg.dur * 0.72, enter * 0.62)).toFixed(3));
            playheadRef.current = nextT;
            setPlayhead(nextT);
          }
        }
      }
    },
    [lyrics, styleState, commitSnapshot, isPlaying, segs, activeLine, playhead],
  );

  const importFontFile = useCallback(
    async (file: File) => {
      try {
        const buf = await file.arrayBuffer();
        const baseName = file.name.replace(/\.(ttf|otf|woff2?|ttc)$/i, '');
        const isShokaki = /shokaki|sarari|しょかき|さらり/i.test(baseName);
        const familyName = isShokaki
          ? 'ShokakiSarari'
          : `CustomFont_${baseName.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
        const label = isShokaki ? HAND_FONT_LABEL : `${baseName}（本地导入）`;
        const face = new FontFace(familyName, buf.slice(0));
        await face.load();
        document.fonts.add(face);
        await saveStoredFont({
          familyName,
          label,
          fileName: file.name,
          isShokaki,
          buffer: buf,
        });
        clearGlyphStrokeCache();

        if (isShokaki) {
          setFontVersion((v) => v + 1);
          setRenderTick((n) => n + 1);
          commitSnapshot(lyrics, { ...styleState, font_label: HAND_FONT_LABEL });
          pushLog(`已加载并记住原版行体字体：${file.name}`);
        } else {
          registerCustomFont(label, familyName, file.name);
          setFontVersion((v) => v + 1);
          setRenderTick((n) => n + 1);
          commitSnapshot(lyrics, { ...styleState, font_label: label });
          pushLog(`已加载并记住本地字体：${file.name}`);
        }
      } catch (err) {
        pushLog(`字体加载失败：${err instanceof Error ? err.message : String(err)}`);
      }
    },
    [commitSnapshot, lyrics, styleState, pushLog],
  );

  const handleImportFontFile = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      await importFontFile(file);
    },
    [importFontFile],
  );

  const handleUseSystemFontName = useCallback(
    (rawName: string) => {
      const clean = rawName.replace(/["']/g, '').trim();
      if (!clean) return;
      const entry = registerSystemFont(clean);
      const prev = loadStoredSystemFontNames();
      const nextNames = [clean, ...prev.filter((n) => n !== clean)].slice(0, 24);
      try {
        localStorage.setItem(SYSTEM_FONTS_STORAGE_KEY, JSON.stringify(nextNames));
      } catch {
        // ignore storage errors
      }
      clearGlyphStrokeCache();
      setFontVersion((v) => v + 1);
      setRenderTick((n) => n + 1);
      commitSnapshot(lyrics, { ...styleState, font_label: entry.label });
      pushLog(`已切换本机系统字体：${clean}`);
    },
    [commitSnapshot, lyrics, styleState, pushLog],
  );

  const handleScanLocalFonts = useCallback(async (): Promise<{
    families: string[];
    error?: string;
    autoMatched?: string;
  }> => {
    const queryFn = (window as unknown as { queryLocalFonts?: () => Promise<BrowserLocalFontData[]> })
      .queryLocalFonts;
    if (typeof queryFn !== 'function') {
      return {
        families: [],
        error: '当前浏览器不支持直接读取系统字体目录，请在下方直接输入字体名或拖入 .ttf 文件',
      };
    }
    try {
      const fonts = await queryFn();
      if (!fonts || fonts.length === 0) {
        return {
          families: [],
          error: '未读取到系统字体（浏览器可能拦截了权限），请在下方直接输入字体名',
        };
      }
      const unique = Array.from(new Set(fonts.map((f) => f.family).filter(Boolean)));
      // Prioritize Japanese/Chinese calligraphy & handwriting fonts first
      const priorityRe = /shokaki|sarari|しょかき|さらり|行書|行书|行体|楷|草|筆|笔|書|手写|文楷|yuji|kouzan|klee|yomogi/i;
      unique.sort((a, b) => {
        const pa = priorityRe.test(a) ? 0 : 1;
        const pb = priorityRe.test(b) ? 0 : 1;
        if (pa !== pb) return pa - pb;
        return a.localeCompare(b, 'ja');
      });

      // If ShokakiSarari is installed in C:\Windows\Fonts, load its real bytes into FontFace & IndexedDB automatically!
      const shokakiMatch = fonts.find((f) =>
        /shokaki|sarari|しょかき|さらり/i.test(`${f.family} ${f.fullName} ${f.postscriptName}`),
      );
      let autoMatched: string | undefined;
      if (shokakiMatch) {
        autoMatched = shokakiMatch.family;
        if (typeof shokakiMatch.blob === 'function') {
          try {
            const blob = await shokakiMatch.blob();
            const buf = await blob.arrayBuffer();
            const face = new FontFace('ShokakiSarari', buf.slice(0));
            await face.load();
            document.fonts.add(face);
            await saveStoredFont({
              familyName: 'ShokakiSarari',
              label: HAND_FONT_LABEL,
              fileName: `${shokakiMatch.family}.ttf`,
              isShokaki: true,
              buffer: buf,
            });
            clearGlyphStrokeCache();
            setFontVersion((v) => v + 1);
            setRenderTick((n) => n + 1);
            commitSnapshot(lyrics, { ...styleState, font_label: HAND_FONT_LABEL });
            pushLog(`已从本机系统字体自动加载原版：${shokakiMatch.family}`);
          } catch {
            handleUseSystemFontName(shokakiMatch.family);
          }
        } else {
          handleUseSystemFontName(shokakiMatch.family);
        }
      }
      return { families: unique, autoMatched };
    } catch {
      return {
        families: [],
        error: '当前预览框受沙箱限制无法扫描系统字体，请直接输入字体名（如 しょかきさらり）或拖入 .ttf',
      };
    }
  }, [commitSnapshot, lyrics, styleState, pushLog, handleUseSystemFontName]);

  // Allow dropping a local .ttf/.otf font file (e.g. ShokakiSarari.ttf) anywhere onto the workspace
  useEffect(() => {
    const onDragOver = (e: DragEvent) => {
      if (e.dataTransfer?.types?.includes('Files')) {
        e.preventDefault();
      }
    };
    const onDrop = (e: DragEvent) => {
      const file = e.dataTransfer?.files?.[0];
      if (!file) return;
      if (/\.(ttf|otf|woff2?)$/i.test(file.name)) {
        e.preventDefault();
        importFontFile(file);
      }
    };
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('drop', onDrop);
    };
  }, [importFontFile]);

  const handleRawLyricsChange = useCallback(
    (nextLyrics: string) => {
      commitSnapshot(nextLyrics, styleState);
    },
    [styleState, commitSnapshot],
  );

  const handleUndo = useCallback(() => {
    if (beatActive) {
      setStatusMessage('点拍中按 Backspace 退一句');
      return;
    }
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setRedoStack((r) => [...r, { lyrics, params: styleState }]);
      setLyrics(last.lyrics);
      setStyleState(last.params);
      setStatusMessage('已撤销');
      return prev.slice(0, -1);
    });
  }, [beatActive, lyrics, styleState]);

  const handleRedo = useCallback(() => {
    if (beatActive) return;
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[prev.length - 1];
      setUndoStack((u) => [...u, { lyrics, params: styleState }]);
      setLyrics(next.lyrics);
      setStyleState(next.params);
      setStatusMessage('已重做');
      return prev.slice(0, -1);
    });
  }, [beatActive, lyrics, styleState]);

  // Apply collection from Style Gallery
  const handleApplyCollection = useCallback(
    (cardId: string) => {
      if (beatActive) {
        setStatusMessage('请先结束点拍');
        return;
      }
      const patch = buildCollectionPatch(cardId);
      const next = { ...styleState, ...patch };
      commitSnapshot(lyrics, next);
      setRightTab('style');
      pushLog(`已套用「${cardId}」 · 保留原文、位置和字号`);
    },
    [beatActive, styleState, lyrics, commitSnapshot, pushLog],
  );

  const handleApplyPen = useCallback(
    (penName: PenName) => {
      if (beatActive) return;
      const patch = buildPenPatch(penName);
      commitSnapshot(lyrics, { ...styleState, ...patch });
      pushLog(`已切换手写笔迹：${penName}`);
    },
    [beatActive, lyrics, styleState, commitSnapshot, pushLog],
  );

  // Seek & segment selection
  const seekTo = useCallback(
    (t: number, pause = true) => {
      const clamped = Math.max(0, Math.min(totalDuration - 0.04, t));
      if (pause) {
        setIsPlaying(false);
        if (videoRef.current) videoRef.current.pause();
      }
      if (videoRef.current && videoUrl) {
        try {
          videoRef.current.currentTime = Math.min(clamped, videoRef.current.duration || clamped);
        } catch {
          // ignore media seek race
        }
      }
      playheadRef.current = clamped;
      setPlayhead(clamped);
      const hit = [...segs].reverse().find((s) => s.t0 <= clamped);
      if (hit) setActiveLine(hit._line);
    },
    [totalDuration, segs, videoUrl],
  );

  const handleSelectLine = useCallback(
    (lineNo: number, switchToRaw = false) => {
      setIsPlaying(false);
      if (videoRef.current) videoRef.current.pause();
      setActiveLine(lineNo);
      const seg = segs.find((s) => s._line === lineNo);
      if (seg) {
        const effEnter =
          renderParams.enter_dur > 0
            ? renderParams.enter_dur
            : Math.min(
                seg.dur * 0.9,
                Math.max(0.45, seg.text.replace(/\n/g, '').length * renderParams.write_dur * 0.72),
              );
        const previewAt = Math.min(
          totalDuration,
          seg.t0 + Math.min(seg.dur * 0.65, Math.max(0.35, effEnter * 0.62)),
        );
        playheadRef.current = previewAt;
        setPlayhead(previewAt);
        if (videoRef.current && videoUrl) {
          try {
            videoRef.current.currentTime = previewAt;
          } catch {
            // ignore
          }
        }
      }
      if (switchToRaw) setLeftTab('raw');
    },
    [segs, renderParams.enter_dur, renderParams.write_dur, totalDuration, videoUrl],
  );

  const handleStepSegment = useCallback(
    (delta: number) => {
      if (segs.length === 0) return;
      const cur = activeSegIndex >= 0 ? activeSegIndex : 0;
      const next = Math.max(0, Math.min(segs.length - 1, cur + delta));
      handleSelectLine(segs[next]._line, false);
    },
    [segs, activeSegIndex, handleSelectLine],
  );

  const handleStepFrame = useCallback(
    (delta: number) => {
      const step = delta / Math.max(1, mediaInfo.fps);
      seekTo(playheadRef.current + step, true);
    },
    [mediaInfo.fps, seekTo],
  );

  // Playback loop (supports loopLine and real video sync)

  useEffect(() => {
    if (!isPlaying) return;

    // Determine loop bounds if loopLine is checked
    let loopStart = 0;
    let loopEnd = totalDuration;
    if (loopLine && activeSegIndex >= 0) {
      const s = segs[activeSegIndex];
      const nextStart =
        activeSegIndex + 1 < segs.length ? segs[activeSegIndex + 1].t0 : totalDuration;
      loopStart = Math.max(0, s.t0);
      loopEnd = Math.min(s.t0 + s.dur, nextStart, totalDuration);
      if (loopEnd - loopStart < 0.12) {
        loopEnd = Math.min(totalDuration, loopStart + Math.max(0.5, s.dur));
      }
    }

    const vid = videoRef.current;
    if (vid && videoUrl) {
      vid.muted = muted;
      if (Math.abs(vid.currentTime - playheadRef.current) > 0.15) {
        vid.currentTime = playheadRef.current;
      }
      vid.play().catch(() => {});
    }

    let raf = 0;
    let lastNow = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastNow) / 1000);
      lastNow = now;

      let nextT: number;
      if (vid && videoUrl && !vid.paused && !vid.ended) {
        nextT = vid.currentTime;
      } else {
        nextT = playheadRef.current + dt;
      }

      if (loopLine && activeSegIndex >= 0) {
        if (nextT >= loopEnd || nextT < loopStart - 0.05) {
          nextT = loopStart;
          if (vid && videoUrl) vid.currentTime = loopStart;
        }
      } else if (nextT >= totalDuration) {
        setPlayhead(totalDuration);
        setIsPlaying(false);
        if (vid && videoUrl) vid.pause();
        return;
      }

      playheadRef.current = nextT;
      setPlayhead(nextT);

      if (!loopLine && !beatActive && leftTab === 'rows') {
        const hit = [...segs].reverse().find((s) => s.t0 <= nextT);
        if (hit) setActiveLine(hit._line);
      }

      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      if (vid) vid.pause();
    };
  }, [isPlaying, loopLine, activeSegIndex, segs, totalDuration, videoUrl, muted, beatActive, leftTab]);

  const handlePlayToggle = useCallback(() => {
    if (isPlaying) {
      setIsPlaying(false);
      return;
    }
    if (loopLine && activeSegIndex >= 0) {
      const s = segs[activeSegIndex];
      if (playhead < s.t0 || playhead >= s.t0 + s.dur) {
        setPlayhead(Math.max(0, s.t0));
        playheadRef.current = Math.max(0, s.t0);
      }
    } else if (playhead >= totalDuration - 0.08) {
      setPlayhead(0);
      playheadRef.current = 0;
    }
    setIsPlaying(true);
  }, [isPlaying, loopLine, activeSegIndex, segs, playhead, totalDuration]);

  // Add new lyric line at current playhead
  const handleAddLine = useCallback(() => {
    if (beatActive) return;
    setIsPlaying(false);
    setLeftTab('raw');
    setSearchQuery('');
    const t = Math.max(0, playhead - offsetNum);
    const lines = lyrics.split(/\r?\n/);
    const insertAt = Math.min(lines.length, Math.max(1, activeLine));
    lines.splice(insertAt, 0, `[${fmtMmss(t)}] 新歌词`);
    commitSnapshot(lines.join('\n'), styleState);
    setActiveLine(insertAt + 1);
    pushLog(`在第 ${insertAt + 1} 行插入 [${fmtMmss(t)}]`);
  }, [beatActive, playhead, offsetNum, lyrics, activeLine, commitSnapshot, styleState, pushLog]);

  // Apply per-line @x/@y/@size overrides
  const handleApplyLineOverrides = useCallback(
    (vals: { x: string; y: string; size: string }) => {
      if (beatActive) return;
      const res = updateLineOverrides(lyrics, activeLine, vals);
      if (res.error) {
        setStatusMessage(res.error);
        return;
      }
      commitSnapshot(res.lyrics, styleState);
      pushLog(`已更新第 ${activeLine} 行单句排版`);
    },
    [beatActive, lyrics, activeLine, commitSnapshot, styleState, pushLog],
  );

  const handleResetLineOverrides = useCallback(() => {
    handleApplyLineOverrides({ x: '', y: '', size: '' });
  }, [handleApplyLineOverrides]);

  const handleDragSubtitleEnd = useCallback(
    (xRatio: number, yRatio: number) => {
      const existingSize =
        activeRow?.params.size !== undefined ? String(activeRow.params.size) : '';
      handleApplyLineOverrides({
        x: xRatio.toFixed(4),
        y: yRatio.toFixed(4),
        size: existingSize,
      });
    },
    [activeRow, handleApplyLineOverrides],
  );

  // Timeline operations: retime, split, auto-align
  const handleRetimeSegment = useCallback(
    (segIdx: number, newT: number) => {
      if (beatActive || segIdx < 0 || segIdx >= segs.length) return;
      const seg = segs[segIdx];
      const row = rows.find((r) => r.line === seg._line);
      if (!row) return;
      const lo = Math.max(0, offsetNum, segIdx > 0 ? segs[segIdx - 1].t0 + 0.04 : 0);
      const hi = segIdx + 1 < segs.length ? segs[segIdx + 1].t0 - 0.04 : totalDuration;
      if (newT < lo || newT > hi) {
        setStatusMessage('调整超出相邻句范围，时间未修改');
        return;
      }
      const nextLyrics = setLineTimeInLyrics(
        lyrics,
        row.line,
        newT - offsetNum,
        row.text,
        row.suffix,
      );
      commitSnapshot(nextLyrics, styleState);
      setActiveLine(row.line);
      pushLog(`第 ${row.line} 行起点移至 ${fmtMmss(newT)}`);
    },
    [beatActive, segs, rows, offsetNum, totalDuration, lyrics, commitSnapshot, styleState, pushLog],
  );

  const handleSplitClip = useCallback(() => {
    if (beatActive) return;
    setIsPlaying(false);
    const res = splitLyricLineAtTime(lyrics, activeLine, playhead, offsetNum, overlapNum);
    if (res.error) {
      setStatusMessage(res.error);
      return;
    }
    commitSnapshot(res.lyrics, styleState);
    setActiveLine(res.nextLine);
    pushLog(`已在 ${fmtMmss(playhead)} 分割句子`);
  }, [beatActive, lyrics, activeLine, playhead, offsetNum, overlapNum, commitSnapshot, styleState, pushLog]);

  const handleAlignClip = useCallback(() => {
    if (beatActive) return;
    if (activeSegIndex < 0) {
      setStatusMessage('请选中已定时的句子，附近需有明显的声音起点');
      return;
    }
    const seg = segs[activeSegIndex];
    const hit = detectOnset(wave, seg.t0, 0.32);
    if (hit === null) {
      setStatusMessage('附近未找到明显的声音突增点');
      return;
    }
    handleRetimeSegment(activeSegIndex, hit);
  }, [beatActive, activeSegIndex, segs, wave, handleRetimeSegment]);

  // Beat tapper key capture
  useEffect(() => {
    if (!beatActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault();
        const untimed = rows.find((r) => r.t0 === null);
        if (!untimed) {
          setBeatActive(false);
          setIsPlaying(false);
          setBeatStatusText('全部句子已打完点！');
          return;
        }
        const leadVal = Number.isFinite(parseFloat(styleState.lead))
          ? parseFloat(styleState.lead)
          : 0.15;
        const tStamp = Math.max(0, playheadRef.current - leadVal - offsetNum);
        const lines = lyrics.split(/\r?\n/);
        const prevLine = lines[untimed.line - 1];
        const nextLyrics = setLineTimeInLyrics(
          lyrics,
          untimed.line,
          tStamp,
          untimed.text,
          untimed.suffix,
        );
        setBeatHistory((h) => [...h, { line: untimed.line, prev: prevLine }]);
        commitSnapshot(nextLyrics, styleState);
        setActiveLine(untimed.line);
        setBeatStatusText(`已打点 [${fmtMmss(tStamp)}] ${untimed.text.slice(0, 18)}`);
      } else if (e.code === 'Backspace') {
        e.preventDefault();
        setBeatHistory((h) => {
          if (h.length === 0) return h;
          const last = h[h.length - 1];
          const lines = lyrics.split(/\r?\n/);
          lines[last.line - 1] = last.prev;
          commitSnapshot(lines.join('\n'), styleState);
          setBeatStatusText(`已撤销第 ${last.line} 行打点`);
          return h.slice(0, -1);
        });
      } else if (e.code === 'Escape') {
        e.preventDefault();
        setBeatActive(false);
        setIsPlaying(false);
        setBeatStatusText('已结束点拍');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [beatActive, rows, styleState, offsetNum, lyrics, commitSnapshot]);

  // Validate lyrics (used by menu & Export dialog)
  const validateLyrics = useCallback((): { ok: boolean; message: string } => {
    if (segs.length === 0) {
      return { ok: false, message: '没有带时间的歌词行，请先写时间或使用点拍器。' };
    }
    if (lyricErrors.length > 0) {
      return {
        ok: false,
        message: `发现 ${lyricErrors.length} 处歌词问题：${lyricErrors.slice(0, 2).join('；')}`,
      };
    }
    const { over, cut } = checkOverrun(segs, mediaInfo.dur);
    if (over.length > 0) {
      return {
        ok: false,
        message: `有 ${over.length} 句起点超出视频时长 (${fmtMmss(mediaInfo.dur)})，请调整时间轴。`,
      };
    }
    const cutNote = cut.length > 0 ? `（其中 ${cut.length} 句结尾自然截断）` : '';
    const msg = `校验通过：共 ${segs.length} 句定时歌词，时间轴正常${cutNote}。`;
    pushLog(msg);
    return { ok: true, message: msg };
  }, [segs, lyricErrors, mediaInfo.dur, pushLog]);

  // Project Save / Load & Video / Lyrics file pickers
  const handleSaveProject = useCallback(
    (saveAs = false) => {
      const data: ProjectFileData = {
        format: 'subtitle-studio/1',
        lyrics,
        params: styleState,
        video: mediaInfo.isDemo ? '' : mediaInfo.name,
        output,
      };
      const fileName =
        saveAs || !projectName.endsWith('.json')
          ? `${output.name || 'subtitle_project'}.json`
          : projectName;
      triggerDownload(
        new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
        fileName,
      );
      setProjectName(fileName);
      pushLog(`已保存工程 ${fileName}`);
    },
    [lyrics, styleState, mediaInfo, output, projectName, pushLog],
  );

  const handleProjectFileChosen = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const data = JSON.parse(text) as Partial<ProjectFileData>;
      if (data.format !== 'subtitle-studio/1' || typeof data.lyrics !== 'string') {
        throw new Error('请选择由「保存工程」生成的 subtitle-studio/1 JSON');
      }
      setIsPlaying(false);
      setLyrics(data.lyrics);
      if (data.params) {
        setStyleState({ ...DEFAULT_STYLE_STATE, ...data.params });
      }
      if (data.output) {
        setOutput({ ...DEFAULT_OUTPUT_SETTINGS, ...data.output });
      }
      setProjectName(file.name);
      setUndoStack([]);
      setRedoStack([]);
      pushLog(`已打开工程 ${file.name}`);
    } catch (err) {
      pushLog(`工程未打开：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleLyricsFileChosen = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const txt = await file.text();
    commitSnapshot(txt, styleState);
    pushLog(`已导入歌词 ${file.name}`);
  };

  const handleVideoFileChosen = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (videoUrl) URL.revokeObjectURL(videoUrl);
    const url = URL.createObjectURL(file);
    setVideoUrl(url);
    setIsPlaying(false);
    setWave(null);
    setWaveMessage('正在解码音轨波形…');
    pushLog(`正在载入素材：${file.name}`);

    // Probe video dimensions & duration via temporary video element
    const probe = document.createElement('video');
    probe.preload = 'metadata';
    probe.src = url;
    probe.onloadedmetadata = () => {
      setMediaInfo({
        w: probe.videoWidth || 1280,
        h: probe.videoHeight || 720,
        fps: 25,
        dur: Number.isFinite(probe.duration) && probe.duration > 0 ? probe.duration : 20,
        name: file.name,
        isDemo: false,
      });
      setOutput((o) => ({
        ...o,
        name: file.name.replace(/\.[^.]+$/, '') || o.name,
      }));
      setRenderTick((n) => n + 1);
    };

    const peaks = await decodeAudioPeaksFromFile(file);
    if (peaks) {
      setWave(peaks);
      pushLog(`音轨波形已就绪 (${(peaks.length / 100).toFixed(1)} 秒)`);
    } else {
      setWaveMessage('此素材无音轨或无法解码波形');
    }
  };

  // User presets
  const handleSavePreset = useCallback(
    (rawName: string) => {
      const name = rawName.trim();
      if (!name) {
        setStatusMessage('请在预设输入框中输入名称');
        return;
      }
      const next = { ...presets, [name]: { ...styleState } };
      setPresets(next);
      try {
        localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore quota errors
      }
      pushLog(`已存预设 · ${name}`);
    },
    [presets, styleState, pushLog],
  );

  const handleApplyPreset = useCallback(
    (name: string) => {
      const preset = presets[name];
      if (!preset) return;
      commitSnapshot(lyrics, {
        ...preset,
        offset: styleState.offset,
        lead: styleState.lead,
      });
      pushLog(`已套用预设 · ${name}`);
    },
    [presets, lyrics, styleState.offset, styleState.lead, commitSnapshot, pushLog],
  );

  // Global keyboard shortcuts matching editor.py & studio.py
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const target = e.target as HTMLElement | null;
      const isEditingText =
        target?.tagName === 'TEXTAREA' ||
        (target?.tagName === 'INPUT' && (target as HTMLInputElement).type !== 'range');

      if (mod && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        setGalleryOpen((v) => !v);
      } else if (mod && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        setExportOpen(true);
      } else if (mod && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setSearchOpen(true);
        setLeftTab('rows');
      } else if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSaveProject(e.shiftKey);
      } else if (mod && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        projectInputRef.current?.click();
      } else if (mod && e.key.toLowerCase() === 'z' && !isEditingText) {
        e.preventDefault();
        handleUndo();
      } else if (mod && e.key.toLowerCase() === 'y' && !isEditingText) {
        e.preventDefault();
        handleRedo();
      } else if (e.key === 'F1') {
        e.preventDefault();
        setHelpOpen((v) => !v);
      } else if (e.key === 'F5') {
        e.preventDefault();
        handlePlayToggle();
      } else if (e.key === 'F11') {
        e.preventDefault();
        setFocusView((v) => !v);
      } else if (e.key === 'Escape' && focusView && !galleryOpen && !exportOpen && !helpOpen) {
        setFocusView(false);
      } else if (e.altKey && e.key === 'ArrowUp') {
        e.preventDefault();
        handleStepSegment(-1);
      } else if (e.altKey && e.key === 'ArrowDown') {
        e.preventDefault();
        handleStepSegment(1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleSaveProject,
    handleUndo,
    handleRedo,
    handlePlayToggle,
    handleStepSegment,
    focusView,
    galleryOpen,
    exportOpen,
    helpOpen,
  ]);

  // Status summary for timeline toolbar matching 组合工作台.png: "第 2 / 6 句 · 手写 · 2.90 秒"
  const activeSeg = activeSegIndex >= 0 ? segs[activeSegIndex] : null;
  const familyLabel =
    styleState.style === 'D' ? '手写' : styleState.collection || styleState.style;
  const timelineSummary =
    statusMessage ||
    (activeSeg
      ? `第 ${activeSegIndex + 1} / ${segs.length} 句  ·  ${familyLabel}  ·  ${activeSeg.dur.toFixed(2)} 秒`
      : `共 ${segs.length} 句  ·  ${familyLabel}`);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#191a20] text-[#e6e6ec]">
      {/* Hidden native file inputs */}
      <input
        ref={videoInputRef}
        type="file"
        accept="video/*,audio/*"
        onChange={handleVideoFileChosen}
        className="hidden"
      />
      <input
        ref={projectInputRef}
        type="file"
        accept=".json,application/json"
        onChange={handleProjectFileChosen}
        className="hidden"
      />
      <input
        ref={lyricsInputRef}
        type="file"
        accept=".txt,.lrc,text/plain"
        onChange={handleLyricsFileChosen}
        className="hidden"
      />
      <input
        ref={fontInputRef}
        type="file"
        accept=".ttf,.otf,.woff,.woff2"
        onChange={handleImportFontFile}
        className="hidden"
      />

      {/* Top Navigation & Action Bar */}
      <TopBar
        projectName={projectName}
        canUndo={undoStack.length > 0}
        canRedo={redoStack.length > 0}
        onOpenProject={() => projectInputRef.current?.click()}
        onSaveProject={() => handleSaveProject(false)}
        onSaveProjectAs={() => handleSaveProject(true)}
        onPickVideo={() => videoInputRef.current?.click()}
        onImportLyrics={() => lyricsInputRef.current?.click()}
        onOpenExport={() => setExportOpen(true)}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onToggleSearch={() => {
          setFocusView(false);
          setLeftTab('rows');
          setSearchOpen((v) => !v);
        }}
        onValidateLyrics={() => {
          const res = validateLyrics();
          setStatusMessage(res.message);
        }}
        onToggleFocus={() => setFocusView((v) => !v)}
        onToggleChecker={() => setChecker((v) => !v)}
        onRefreshPreview={() => setRenderTick((n) => n + 1)}
        onToggleLog={() => setLogVisible((v) => !v)}
        onResetLayout={() => {
          setFocusView(false);
          setZoomView('适应');
          setStatusMessage('已恢复默认工作台布局');
        }}
        onOpenHelp={() => setHelpOpen(true)}
      />

      {/* Main Workspace: Three columns */}
      <main className="flex min-h-0 flex-1 overflow-hidden">
        {!focusView && (
          <div className="w-[260px] shrink-0 lg:w-[285px]">
            <LyricsPanel
              tab={leftTab}
              onTabChange={setLeftTab}
              rows={rows}
              rawLyrics={lyrics}
              onRawLyricsChange={handleRawLyricsChange}
              activeLine={activeLine}
              onSelectLine={handleSelectLine}
              onAddLine={handleAddLine}
              searchOpen={searchOpen}
              onToggleSearch={() => {
                setSearchOpen((v) => {
                  if (v) setSearchQuery('');
                  return !v;
                });
              }}
              searchQuery={searchQuery}
              onSearchQueryChange={setSearchQuery}
              offset={styleState.offset}
              onOffsetChange={(offset) => handleUpdateStyle({ offset })}
              beatPanelOpen={beatPanelOpen}
              onToggleBeatPanel={() => {
                if (beatPanelOpen && beatActive) setBeatActive(false);
                if (!beatPanelOpen) setLeftTab('raw');
                setBeatPanelOpen((v) => !v);
              }}
              beatActive={beatActive}
              onToggleBeatTap={() => {
                if (beatActive) {
                  setBeatActive(false);
                  setIsPlaying(false);
                  setBeatStatusText('已停止点拍');
                } else {
                  setLeftTab('raw');
                  setBeatActive(true);
                  setIsPlaying(true);
                  setBeatStatusText('点拍进行中：空格打下一句，Backspace 退一句，Esc 结束');
                }
              }}
              onBeatPlayToggle={handlePlayToggle}
              onBeatPlayHere={() => {
                if (activeSeg) {
                  seekTo(Math.max(0, activeSeg.t0 - 0.5), false);
                  setIsPlaying(true);
                }
              }}
              lead={styleState.lead}
              onLeadChange={(lead) => handleUpdateStyle({ lead })}
              beatStatusText={beatStatusText}
              isPlaying={isPlaying}
              onPauseForEdit={() => setIsPlaying(false)}
            />
          </div>
        )}

        <PreviewStage
          mediaInfo={mediaInfo}
          videoUrl={videoUrl}
          videoRef={videoRef}
          playhead={playhead}
          duration={totalDuration}
          isPlaying={isPlaying}
          muted={muted}
          checker={checker}
          loopLine={loopLine}
          focusView={focusView}
          zoomView={zoomView}
          segs={segs}
          activeLine={activeLine}
          styleCode={styleState.style}
          renderParams={renderParams}
          kanjiVG={kanjiVG}
          renderTick={renderTick}
          onZoomViewChange={setZoomView}
          onToggleLoopLine={() => setLoopLine((v) => !v)}
          onToggleChecker={() => setChecker((v) => !v)}
          onToggleFocus={() => setFocusView((v) => !v)}
          onToggleMute={() => setMuted((v) => !v)}
          onPlayToggle={handlePlayToggle}
          onStepSegment={handleStepSegment}
          onStepFrame={handleStepFrame}
          onOpenMediaInfo={() => videoInputRef.current?.click()}
          onDragSubtitleEnd={handleDragSubtitleEnd}
          onStatusMessage={setStatusMessage}
        />

        {!focusView && (
          <div className="w-[300px] shrink-0 lg:w-[325px]">
            <InspectorPanel
              tab={rightTab}
              onTabChange={setRightTab}
              styleState={styleState}
              onUpdateStyle={handleUpdateStyle}
              onApplyPen={handleApplyPen}
              onOpenGallery={() => setGalleryOpen(true)}
              activeLine={activeLine}
              activeLineOverrides={activeRow?.params ?? {}}
              onApplyLineOverrides={handleApplyLineOverrides}
              onResetLineOverrides={handleResetLineOverrides}
              presetNames={Object.keys(presets)}
              onSavePreset={handleSavePreset}
              onApplyPreset={handleApplyPreset}
              logVisible={logVisible}
              logs={logs}
              kanjiVG={kanjiVG}
              fontVersion={fontVersion}
              onImportFont={() => fontInputRef.current?.click()}
              onUseSystemFontName={handleUseSystemFontName}
              onScanLocalFonts={handleScanLocalFonts}
              onReplayLine={() => {
                if (!activeSeg) return;
                const startT = Math.max(0, activeSeg.t0);
                playheadRef.current = startT;
                setPlayhead(startT);
                if (videoRef.current && videoUrl) {
                  try {
                    videoRef.current.currentTime = startT;
                  } catch {
                    // ignore
                  }
                }
                setIsPlaying(true);
                pushLog(`重播第 ${activeSegIndex + 1} 句逐笔书写`);
              }}
            />
          </div>
        )}
      </main>

      {/* Bottom Timeline & Waveform */}
      {!focusView && (
        <TimelinePanel
          segs={segs}
          activeLine={activeLine}
          playhead={playhead}
          duration={totalDuration}
          videoDuration={mediaInfo.dur}
          wave={wave}
          waveMessage={waveMessage}
          snap={snap}
          statusText={timelineSummary}
          onToggleSnap={() => setSnap((v) => !v)}
          onSplitClip={handleSplitClip}
          onAlignClip={handleAlignClip}
          onSeek={(t) => seekTo(t, true)}
          onRetimeSegment={handleRetimeSegment}
        />
      )}

      {/* Modals */}
      <GalleryModal
        open={galleryOpen}
        onClose={() => setGalleryOpen(false)}
        onSelectCard={handleApplyCollection}
        kanjiVG={kanjiVG}
        fontVersion={fontVersion}
      />

      <ExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        output={output}
        onUpdateOutput={(patch) => setOutput((o) => ({ ...o, ...patch }))}
        segs={segs}
        mediaInfo={mediaInfo}
        duration={totalDuration}
        styleCode={styleState.style}
        renderParams={renderParams}
        kanjiVG={kanjiVG}
        onValidateLyrics={validateLyrics}
        onLog={pushLog}
      />

      <HelpModal open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  );
}

export default App;
