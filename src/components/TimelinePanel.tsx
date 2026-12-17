import React, { useEffect, useRef, useState } from 'react';
import { AudioLines, Magnet, Minus, Plus, Scissors } from 'lucide-react';
import { detectOnset, fmtMmss } from '../core/lyrics';
import type { Segment } from '../core/types';

export interface TimelinePanelProps {
  segs: Segment[];
  activeLine: number;
  playhead: number;
  duration: number;
  videoDuration: number;
  wave: Float32Array | null;
  waveMessage: string;
  snap: boolean;
  statusText: string;
  onToggleSnap: () => void;
  onSplitClip: () => void;
  onAlignClip: () => void;
  onSeek: (t: number) => void;
  onRetimeSegment: (segIndex: number, newTime: number) => void;
}

const GUTTER = 88;
const RULER_H = 30;

export const TimelinePanel: React.FC<TimelinePanelProps> = ({
  segs,
  activeLine,
  playhead,
  duration,
  videoDuration,
  wave,
  waveMessage,
  snap,
  statusText,
  onToggleSnap,
  onSplitClip,
  onAlignClip,
  onSeek,
  onRetimeSegment,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const [zoom, setZoom] = useState(4); // span = 2^(8 - zoom), zoom=4 => 16s window
  const [startSec, setStartSec] = useState(0);
  const [size, setSize] = useState({ w: 1200, h: 150 });
  const [dragInfo, setDragInfo] = useState<{
    startX: number;
    segIndex: number | null;
    origT0: number;
    previewT: number;
    moved: boolean;
  } | null>(null);

  const span = Math.pow(2, 8 - zoom);
  const safeDur = Math.max(duration, 0.5);
  const maxStart = Math.max(0, safeDur - span);
  const clampedStart = Math.max(0, Math.min(startSec, maxStart));
  const pps = Math.max(1, (size.w - GUTTER) / span);

  const timeToX = (t: number) => GUTTER + (t - clampedStart) * pps;
  const xToTime = (x: number) => Math.max(0, Math.min(safeDur, clampedStart + (x - GUTTER) / pps));

  // Track canvas container size
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const obs = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect;
      if (r && r.width > 60 && r.height > 40) {
        setSize({ w: Math.round(r.width), h: Math.round(r.height) });
      }
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  // Follow playhead when outside visible window
  useEffect(() => {
    if (playhead < clampedStart || playhead > clampedStart + span) {
      setStartSec(Math.max(0, Math.min(maxStart, playhead - span * 0.2)));
    }
  }, [playhead, span, maxStart]);

  // Draw timeline canvas (ruler, subtitle track, audio waveform track, playhead)
  useEffect(() => {
    const cvs = canvasRef.current;
    if (!cvs) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const { w, h } = size;
    if (cvs.width !== Math.round(w * dpr) || cvs.height !== Math.round(h * dpr)) {
      cvs.width = Math.round(w * dpr);
      cvs.height = Math.round(h * dpr);
    }
    const ctx = cvs.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.scale(dpr, dpr);

    const audioY = Math.round((h + RULER_H) / 2);

    // Background
    ctx.fillStyle = '#191a20';
    ctx.fillRect(0, 0, w, h);

    // Audio track dark blue-violet band matching timeline.py (#222232)
    ctx.fillStyle = '#222232';
    ctx.fillRect(GUTTER, audioY, w - GUTTER, h - audioY);

    // Audio waveform (#a39af5)
    if (wave && wave.length > 0) {
      const midY = audioY + (h - audioY) / 2;
      const maxAmp = (h - audioY) * 0.45;
      ctx.strokeStyle = '#a39af5';
      ctx.lineWidth = 1;
      ctx.beginPath();
      const trackW = Math.max(1, w - GUTTER);
      for (let px = 0; px < trackW; px++) {
        const t0 = clampedStart + (px / trackW) * span;
        const t1 = clampedStart + ((px + 1) / trackW) * span;
        const lo = Math.floor(t0 * 100);
        const hi = Math.max(lo + 1, Math.floor(t1 * 100));
        if (lo >= wave.length) break;
        let peak = 0;
        for (let k = Math.max(0, lo); k < Math.min(wave.length, hi); k++) {
          if (wave[k] > peak) peak = wave[k];
        }
        const v = Math.max(1, maxAmp * Math.pow(peak, 1.1));
        ctx.moveTo(GUTTER + px + 0.5, midY - v);
        ctx.lineTo(GUTTER + px + 0.5, midY + v);
      }
      ctx.stroke();
    } else {
      ctx.fillStyle = '#acadbb';
      ctx.font = '12px "Microsoft YaHei UI", sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText(waveMessage, GUTTER + 14, (audioY + h) / 2);
    }

    // Time ruler ticks & stamps
    const tickOptions = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120];
    const tick = tickOptions.find((p) => p * pps >= 72) ?? 120;
    const firstTick = Math.floor(clampedStart / tick);
    const lastTick = Math.ceil((clampedStart + span) / tick);

    ctx.font = '11.5px "JetBrains Mono", Consolas, monospace';
    ctx.textBaseline = 'top';
    for (let n = firstTick; n <= lastTick; n++) {
      const tx = timeToX(n * tick);
      const stamp = fmtMmss(n * tick);
      const label = tick < 1 ? stamp : stamp.split('.')[0];
      if (tx >= GUTTER - 20 && tx <= w) {
        ctx.fillStyle = '#e6e6ec';
        ctx.fillText(label, tx + 3, 5);
      }
      ctx.strokeStyle = '#727384';
      ctx.lineWidth = 1;
      for (let j = 0; j < 10; j++) {
        const subX = tx + (j * tick * pps) / 10;
        if (subX < GUTTER || subX > w) continue;
        const tickLen = j === 0 ? 11 : j === 5 ? 7 : 4;
        ctx.beginPath();
        ctx.moveTo(Math.round(subX) + 0.5, RULER_H - tickLen);
        ctx.lineTo(Math.round(subX) + 0.5, RULER_H);
        ctx.stroke();
      }
    }

    // Subtitle clips
    const clipInset = Math.max(4, (audioY - RULER_H) * 0.16);
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      const isDragged = dragInfo?.segIndex === i && dragInfo.moved;
      const tStart = isDragged ? dragInfo.previewT : s.t0;
      const nextStart = i + 1 < segs.length ? segs[i + 1].t0 : safeDur;
      const tEnd = Math.min(tStart + s.dur, isDragged ? tStart + s.dur : nextStart);
      const x1 = Math.max(GUTTER + 1, timeToX(tStart) + 1);
      const x2 = Math.min(w - 1, timeToX(tEnd) - 1);
      if (x2 <= x1 + 2) continue;

      const hot = s._line === activeLine;
      const outside = tStart + s.dur <= 0 || (videoDuration > 0 && tStart >= videoDuration);
      const clipped = tStart < 0 || (videoDuration > 0 && tStart + s.dur > videoDuration);

      const fill = hot ? '#443961' : outside ? '#662f45' : clipped ? '#574236' : '#2d2e38';
      const stroke = hot ? '#ab95ff' : '#444550';

      ctx.fillStyle = fill;
      ctx.fillRect(x1, RULER_H + clipInset, x2 - x1, audioY - RULER_H - clipInset * 2);
      ctx.strokeStyle = stroke;
      ctx.lineWidth = hot ? 1.8 : 1;
      ctx.strokeRect(
        x1 + 0.5,
        RULER_H + clipInset + 0.5,
        x2 - x1 - 1,
        audioY - RULER_H - clipInset * 2 - 1,
      );

      if (clipped) {
        ctx.strokeStyle = outside ? '#ff758c' : '#ffbb77';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x1, RULER_H + clipInset + 1);
        ctx.lineTo(x2, RULER_H + clipInset + 1);
        ctx.stroke();
      }

      // Clip label text
      const availW = x2 - x1 - 14;
      if (availW > 18) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(x1 + 6, RULER_H + clipInset, availW, audioY - RULER_H - clipInset * 2);
        ctx.clip();
        ctx.fillStyle = '#e6e6ec';
        ctx.font = '12.5px "Microsoft YaHei UI", "Noto Sans SC", sans-serif';
        ctx.textBaseline = 'middle';
        ctx.fillText(s.text.replace(/\n/g, ' '), x1 + 7, (RULER_H + audioY) / 2);
        ctx.restore();
      }
    }

    // Left track gutter labels
    ctx.fillStyle = '#191a20';
    ctx.fillRect(0, 0, GUTTER, h);
    ctx.strokeStyle = '#393a45';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, RULER_H + 0.5);
    ctx.lineTo(w, RULER_H + 0.5);
    ctx.moveTo(0, audioY + 0.5);
    ctx.lineTo(w, audioY + 0.5);
    ctx.moveTo(GUTTER + 0.5, 0);
    ctx.lineTo(GUTTER + 0.5, h);
    ctx.stroke();

    ctx.fillStyle = '#e6e6ec';
    ctx.font = '13px "Microsoft YaHei UI", sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('T  字幕', 16, (RULER_H + audioY) / 2);
    ctx.fillText('♫  音频', 16, (audioY + h) / 2);

    // Playhead cursor (#ab95ff)
    const curT = dragInfo ? dragInfo.previewT : playhead;
    const headX = timeToX(curT);
    if (headX >= GUTTER && headX <= w) {
      ctx.strokeStyle = '#ab95ff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(headX, RULER_H - 3);
      ctx.lineTo(headX, h);
      ctx.stroke();

      ctx.fillStyle = '#ab95ff';
      ctx.beginPath();
      ctx.moveTo(headX - 6, RULER_H - 11);
      ctx.lineTo(headX + 6, RULER_H - 11);
      ctx.lineTo(headX, RULER_H);
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore();
  }, [size, segs, activeLine, playhead, clampedStart, span, pps, wave, waveMessage, videoDuration, dragInfo, safeDur]);

  const hitTestClip = (x: number, y: number): number | null => {
    const audioY = Math.round((size.h + RULER_H) / 2);
    if (y <= RULER_H || y >= audioY || x < GUTTER) return null;
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      const nextStart = i + 1 < segs.length ? segs[i + 1].t0 : safeDur;
      const x1 = timeToX(s.t0);
      const x2 = timeToX(Math.min(s.t0 + s.dur, nextStart));
      if (x >= x1 && x <= x2) return i;
    }
    return null;
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    if (x < GUTTER) return;
    const clipIdx = hitTestClip(x, y);
    const t = xToTime(x);
    setDragInfo({
      startX: x,
      segIndex: clipIdx,
      origT0: clipIdx !== null ? segs[clipIdx].t0 : t,
      previewT: clipIdx !== null ? segs[clipIdx].t0 : t,
      moved: false,
    });
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!dragInfo) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const dx = x - dragInfo.startX;
    const moved = dragInfo.moved || Math.abs(dx) > 3;

    if (dragInfo.segIndex !== null && moved) {
      let target = Math.max(0, dragInfo.origT0 + dx / pps);
      if (snap) {
        const near = detectOnset(wave, target, Math.min(0.12, 10 / pps));
        if (near !== null) target = near;
        if (Math.abs(target - playhead) * pps <= 8) target = playhead;
      }
      setDragInfo({ ...dragInfo, moved: true, previewT: target });
    } else {
      setDragInfo({ ...dragInfo, moved, previewT: xToTime(x) });
    }
  };

  const handleMouseUp = () => {
    if (!dragInfo) return;
    const info = dragInfo;
    setDragInfo(null);
    if (info.segIndex !== null && info.moved) {
      onRetimeSegment(info.segIndex, info.previewT);
    } else {
      onSeek(info.previewT);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      setZoom((z) => Math.max(0, Math.min(8, z + (e.deltaY < 0 ? 0.5 : -0.5))));
    } else {
      const delta = (e.deltaY > 0 ? 1 : -1) * span * 0.1;
      setStartSec((s) => Math.max(0, Math.min(maxStart, s + delta)));
    }
  };

  return (
    <section
      aria-label="时间轴与音频波形"
      className="flex h-[205px] shrink-0 flex-col border-t border-[#393a45] bg-[#191a20] select-none"
    >
      {/* Timeline toolbar */}
      <div className="flex h-[36px] shrink-0 items-center justify-between border-b border-[#393a45] px-2.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={onSplitClip}
            className="inline-flex items-center gap-1.5 rounded-[3px] px-2.5 py-1 text-[12.5px] text-[#e6e6ec] hover:bg-[#24252e] cursor-pointer"
          >
            <Scissors className="h-3.5 w-3.5" />
            <span>分割</span>
          </button>

          <button
            type="button"
            onClick={onToggleSnap}
            aria-pressed={snap}
            className={`inline-flex items-center gap-1.5 rounded-[3px] px-2.5 py-1 text-[12.5px] transition-colors cursor-pointer ${
              snap
                ? 'bg-[#ab95ff] font-bold text-[#161320]'
                : 'text-[#e6e6ec] hover:bg-[#24252e]'
            }`}
          >
            <Magnet className="h-3.5 w-3.5" />
            <span>吸附</span>
          </button>

          <button
            type="button"
            onClick={onAlignClip}
            className="inline-flex items-center gap-1.5 rounded-[3px] px-2.5 py-1 text-[12.5px] text-[#e6e6ec] hover:bg-[#24252e] cursor-pointer"
          >
            <AudioLines className="h-3.5 w-3.5" />
            <span>自动对齐</span>
          </button>

          <span
            data-testid="timeline-status"
            className="ml-2 truncate text-[12px] text-[#acadbb]"
          >
            {statusText}
          </span>
        </div>

        {/* Zoom controls */}
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0, z - 1))}
            aria-label="缩小时间轴"
            className="rounded-[3px] p-1 text-[#e6e6ec] hover:bg-[#24252e] cursor-pointer"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <input
            type="range"
            min={0}
            max={8}
            step={0.25}
            value={zoom}
            aria-label="时间轴缩放"
            onChange={(e) => setZoom(parseFloat(e.target.value))}
            className="studio-range w-[128px]"
          />
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(8, z + 1))}
            aria-label="放大时间轴"
            className="rounded-[3px] p-1 text-[#e6e6ec] hover:bg-[#24252e] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Canvas track area */}
      <div ref={containerRef} className="relative min-h-0 flex-1 overflow-hidden">
        <canvas
          ref={canvasRef}
          data-testid="timeline-canvas"
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={() => dragInfo && handleMouseUp()}
          onWheel={handleWheel}
          className="h-full w-full cursor-crosshair block"
        />
      </div>
    </section>
  );
};
