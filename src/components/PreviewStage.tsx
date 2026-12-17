import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { fmtMmss } from '../core/lyrics';
import { drawCheckerboard, drawDemoScene, drawSegmentToCanvas, type RenderedBox } from '../core/renderer';
import type { KanjiVGMap, MediaInfo, RenderParams, Segment, StyleCode } from '../core/types';
import { CheckerIcon } from './StudioIcons';

export interface PreviewStageProps {
  mediaInfo: MediaInfo;
  videoUrl: string | null;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  playhead: number;
  duration: number;
  isPlaying: boolean;
  muted: boolean;
  checker: boolean;
  loopLine: boolean;
  focusView: boolean;
  zoomView: string;
  segs: Segment[];
  activeLine: number;
  styleCode: StyleCode;
  renderParams: RenderParams;
  kanjiVG: KanjiVGMap | null;
  renderTick: number;
  onZoomViewChange: (z: string) => void;
  onToggleLoopLine: () => void;
  onToggleChecker: () => void;
  onToggleFocus: () => void;
  onToggleMute: () => void;
  onPlayToggle: () => void;
  onStepSegment: (delta: number) => void;
  onStepFrame: (delta: number) => void;
  onOpenMediaInfo: () => void;
  onDragSubtitleEnd: (xRatio: number, yRatio: number) => void;
  onStatusMessage: (msg: string) => void;
}

export const PreviewStage: React.FC<PreviewStageProps> = ({
  mediaInfo,
  videoUrl,
  videoRef,
  playhead,
  duration,
  isPlaying,
  muted,
  checker,
  loopLine,
  focusView,
  zoomView,
  segs,
  activeLine,
  styleCode,
  renderParams,
  kanjiVG,
  renderTick,
  onZoomViewChange,
  onToggleLoopLine,
  onToggleChecker,
  onToggleFocus,
  onToggleMute,
  onPlayToggle,
  onStepSegment,
  onStepFrame,
  onOpenMediaInfo,
  onDragSubtitleEnd,
  onStatusMessage,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const lastBoxRef = useRef<RenderedBox | null>(null);

  const [dragState, setDragState] = useState<{
    startClientX: number;
    startClientY: number;
    dx: number;
    dy: number;
    baseX: number;
    baseY: number;
  } | null>(null);
  const [hoveringSubtitle, setHoveringSubtitle] = useState(false);

  // Render canvas frame whenever state or playhead updates
  useEffect(() => {
    const cvs = canvasRef.current;
    if (!cvs) return;
    const cw = mediaInfo.w || 1280;
    const ch = mediaInfo.h || 720;
    if (cvs.width !== cw || cvs.height !== ch) {
      cvs.width = cw;
      cvs.height = ch;
    }
    const ctx = cvs.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, cw, ch);

    if (checker) {
      drawCheckerboard(ctx, cw, ch, Math.max(12, Math.round(cw / 64)));
    } else if (videoUrl && videoRef.current && videoRef.current.readyState >= 2) {
      ctx.drawImage(videoRef.current, 0, 0, cw, ch);
    } else {
      drawDemoScene(ctx, cw, ch, playhead);
    }

    // Draw all active subtitle segments at current playhead
    let currentBox: RenderedBox | null = null;
    const activeSegs = segs.filter((s) => playhead >= s.t0 && playhead < s.t0 + s.dur);
    for (const s of activeSegs) {
      let drawSeg = s;
      if (dragState && activeSegs.length === 1 && s._line === activeLine) {
        const rect = cvs.getBoundingClientRect();
        const scaleX = rect.width > 0 ? cw / rect.width : 1;
        const scaleY = rect.height > 0 ? ch / rect.height : 1;
        const nx = Math.max(0, Math.min(1, dragState.baseX + (dragState.dx * scaleX) / cw));
        const ny = Math.max(0, Math.min(1, dragState.baseY + (dragState.dy * scaleY) / ch));
        drawSeg = { ...s, params: { ...s.params, x: nx, y: ny } };
      }
      const box = drawSegmentToCanvas(
        ctx,
        playhead,
        drawSeg,
        styleCode,
        renderParams,
        cw,
        ch,
        kanjiVG,
      );
      if (box && s._line === activeLine) {
        currentBox = box;
      }
    }

    // Subtle selection outline during drag
    if (dragState && currentBox) {
      ctx.save();
      ctx.strokeStyle = 'rgba(171, 149, 255, 0.85)';
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = 2;
      ctx.strokeRect(currentBox.x, currentBox.y, currentBox.w, currentBox.h);
      ctx.restore();
    }

    lastBoxRef.current = currentBox;
  }, [
    mediaInfo.w,
    mediaInfo.h,
    videoUrl,
    videoRef,
    playhead,
    checker,
    segs,
    activeLine,
    styleCode,
    renderParams,
    kanjiVG,
    dragState,
    renderTick,
  ]);

  const pointInSubtitle = (clientX: number, clientY: number): boolean => {
    const cvs = canvasRef.current;
    const box = lastBoxRef.current;
    if (!cvs || !box || isPlaying) return false;
    const rect = cvs.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    const cx = ((clientX - rect.left) / rect.width) * cvs.width;
    const cy = ((clientY - rect.top) / rect.height) * cvs.height;
    return (
      cx >= box.x - 16 &&
      cx <= box.x + box.w + 16 &&
      cy >= box.y - 16 &&
      cy <= box.y + box.h + 16
    );
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (isPlaying || !pointInSubtitle(e.clientX, e.clientY)) return;
    const visible = segs.filter((s) => playhead >= s.t0 && playhead < s.t0 + s.dur);
    if (visible.length !== 1 || visible[0]._line !== activeLine) {
      onStatusMessage('请在只有本句的画面上拖动字幕');
      return;
    }
    const seg = visible[0];
    setDragState({
      startClientX: e.clientX,
      startClientY: e.clientY,
      dx: 0,
      dy: 0,
      baseX: seg.params.x ?? renderParams.x,
      baseY: seg.params.y ?? renderParams.y,
    });
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (dragState) {
      setDragState((prev) =>
        prev
          ? {
              ...prev,
              dx: e.clientX - prev.startClientX,
              dy: e.clientY - prev.startClientY,
            }
          : null,
      );
      return;
    }
    setHoveringSubtitle(pointInSubtitle(e.clientX, e.clientY));
  };

  const handleMouseUp = () => {
    if (!dragState) return;
    const cvs = canvasRef.current;
    const { dx, dy, baseX, baseY } = dragState;
    setDragState(null);
    if (!cvs || Math.abs(dx) + Math.abs(dy) < 3) return;
    const rect = cvs.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = Math.max(0, Math.min(1, baseX + dx / rect.width));
    const ny = Math.max(0, Math.min(1, baseY + dy / rect.height));
    onDragSubtitleEnd(Number(nx.toFixed(4)), Number(ny.toFixed(4)));
  };

  const zoomScale =
    zoomView === '50%' ? 0.5 : zoomView === '100%' ? 1 : zoomView === '150%' ? 1.5 : null;

  const metaSummary = `${mediaInfo.w}×${mediaInfo.h}  ${mediaInfo.fps.toFixed(
    mediaInfo.fps % 1 === 0 ? 0 : 3,
  )}fps  ${fmtMmss(duration)}${mediaInfo.isDemo ? ' · 演示画布' : ` · ${mediaInfo.name}`}`;

  return (
    <section className="flex h-full min-h-0 min-w-0 flex-1 flex-col bg-[#191a20]">
      {/* Monitor header */}
      <div className="flex h-[38px] shrink-0 items-center justify-between border-b border-[#393a45] px-3 select-none">
        <div className="flex min-w-0 items-center gap-3">
          <span className="shrink-0 text-[13.5px] font-medium text-[#e6e6ec]">预览</span>
          <button
            type="button"
            onClick={onOpenMediaInfo}
            title="点击查看或更换视频素材"
            className="truncate text-[12px] text-[#acadbb] hover:text-[#e6e6ec] cursor-pointer"
          >
            {metaSummary}
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <select
            aria-label="预览缩放"
            value={zoomView}
            onChange={(e) => onZoomViewChange(e.target.value)}
            className="rounded-[2px] border border-[#50515e] bg-[#24252e] px-2 py-0.5 text-[12px] text-[#e6e6ec] focus:border-[#ab95ff] focus:outline-none cursor-pointer"
          >
            <option value="适应">适应</option>
            <option value="50%">50%</option>
            <option value="100%">100%</option>
            <option value="150%">150%</option>
          </select>

          <label className="inline-flex items-center gap-1.5 text-[12.5px] text-[#e6e6ec] cursor-pointer">
            <input
              type="checkbox"
              checked={loopLine}
              onChange={onToggleLoopLine}
              className="h-3.5 w-3.5 accent-[#ab95ff] cursor-pointer"
            />
            <span>循环本句</span>
          </label>

          <button
            type="button"
            onClick={onToggleChecker}
            aria-label="透明网格"
            aria-pressed={checker}
            title="切换透明 alpha 网格"
            className={`rounded-[3px] p-1.5 transition-colors cursor-pointer ${
              checker
                ? 'bg-[#514575] text-white ring-1 ring-[#ab95ff]'
                : 'text-[#e6e6ec] hover:bg-[#24252e]'
            }`}
          >
            <CheckerIcon className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onToggleFocus}
            aria-label={focusView ? '退出专注预览' : '专注预览'}
            title="专注预览 (F11)"
            className={`rounded-[3px] p-1.5 transition-colors cursor-pointer ${
              focusView
                ? 'bg-[#514575] text-white ring-1 ring-[#ab95ff]'
                : 'text-[#e6e6ec] hover:bg-[#24252e]'
            }`}
          >
            {focusView ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Canvas stage */}
      <div
        ref={stageRef}
        className="relative flex min-h-0 flex-1 items-center justify-center overflow-auto bg-[#101116] p-2"
      >
        <video
          ref={videoRef}
          src={videoUrl ?? undefined}
          muted={muted}
          playsInline
          className="hidden"
        />
        <canvas
          ref={canvasRef}
          data-testid="preview-canvas"
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={() => {
            if (dragState) handleMouseUp();
            setHoveringSubtitle(false);
          }}
          style={
            zoomScale
              ? {
                  width: `${Math.round(mediaInfo.w * zoomScale)}px`,
                  height: `${Math.round(mediaInfo.h * zoomScale)}px`,
                }
              : undefined
          }
          className={`${
            zoomScale ? 'max-w-none' : 'max-h-full max-w-full object-contain'
          } shadow-2xl ${dragState || hoveringSubtitle ? 'cursor-move' : 'cursor-default'}`}
        />
      </div>

      {/* Transport bar */}
      <div className="relative flex h-[40px] shrink-0 items-center justify-between border-t border-[#393a45] bg-[#191a20] px-3 select-none">
        <div
          data-testid="timecode"
          className="font-mono text-[13px] tracking-tight text-[#ab95ff]"
        >
          {fmtMmss(playhead)} / {fmtMmss(duration)}
        </div>

        <div className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center gap-1.5">
          <button
            type="button"
            onClick={() => onStepSegment(-1)}
            aria-label="上一句"
            title="上一句 (Alt+↑)"
            className="rounded-[3px] p-1.5 text-[#e6e6ec] hover:bg-[#24252e] cursor-pointer"
          >
            <SkipBack className="h-4 w-4 fill-current" />
          </button>
          <button
            type="button"
            onClick={() => onStepFrame(-1)}
            aria-label="上一帧"
            title="上一帧"
            className="rounded-[3px] p-1.5 text-[#e6e6ec] hover:bg-[#24252e] cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onPlayToggle}
            aria-label={isPlaying ? '暂停' : '播放预览'}
            title="播放 / 暂停 (F5)"
            className="rounded-[3px] p-1.5 text-white hover:bg-[#24252e] cursor-pointer"
          >
            {isPlaying ? (
              <Pause className="h-5 w-5 fill-current" />
            ) : (
              <Play className="h-5 w-5 fill-current" />
            )}
          </button>
          <button
            type="button"
            onClick={() => onStepFrame(1)}
            aria-label="下一帧"
            title="下一帧"
            className="rounded-[3px] p-1.5 text-[#e6e6ec] hover:bg-[#24252e] cursor-pointer"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onStepSegment(1)}
            aria-label="下一句"
            title="下一句 (Alt+↓)"
            className="rounded-[3px] p-1.5 text-[#e6e6ec] hover:bg-[#24252e] cursor-pointer"
          >
            <SkipForward className="h-4 w-4 fill-current" />
          </button>
        </div>

        <button
          type="button"
          onClick={onToggleMute}
          aria-label={muted ? '取消静音' : '静音'}
          title={muted ? '取消静音' : '静音'}
          className="rounded-[3px] p-1.5 text-[#e6e6ec] hover:bg-[#24252e] cursor-pointer"
        >
          {muted ? <VolumeX className="h-4 w-4 text-[#acadbb]" /> : <Volume2 className="h-4 w-4" />}
        </button>
      </div>
    </section>
  );
};
