import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import {
  buildCollectionPatch,
  DEFAULT_STYLE_STATE,
  GALLERY_CARDS,
  stateToRenderParams,
  type GalleryCardSpec,
} from '../core/styleBank';
import { drawSegmentToCanvas } from '../core/renderer';
import type { KanjiVGMap, StyleState } from '../core/types';

export interface GalleryModalProps {
  open: boolean;
  onClose: () => void;
  onSelectCard: (cardId: string) => void;
  kanjiVG: KanjiVGMap | null;
  fontVersion?: number;
}

const GalleryCard: React.FC<{
  card: GalleryCardSpec;
  kanjiVG: KanjiVGMap | null;
  fontVersion: number;
  onSelect: () => void;
}> = ({ card, kanjiVG, fontVersion, onSelect }) => {
  const cvsRef = useRef<HTMLCanvasElement>(null);
  const [hovered, setHovered] = useState(false);
  const [fontTick, setFontTick] = useState(0);

  useEffect(() => {
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => setFontTick((n) => n + 1));
    }
  }, []);

  const sampleState: StyleState = {
    ...DEFAULT_STYLE_STATE,
    ...buildCollectionPatch(card.id),
    pos_x: '0.5',
    pos_y: '0.5',
    size: card.family === '极简' ? '36' : card.family === '手写' ? '68' : '64',
    keyword: card.family === '设计排版' ? '呼吸' : '',
  };
  const rp = stateToRenderParams(sampleState);
  const segDur = rp.enter_dur + 1.05 + rp.exit_dur;
  const stillTime = card.family === '氛围' ? rp.enter_dur * 0.66 : rp.enter_dur + 0.18;

  const drawFrame = (t: number) => {
    const cvs = cvsRef.current;
    if (!cvs) return;
    const ctx = cvs.getContext('2d');
    if (!ctx) return;
    const w = cvs.width;
    const h = cvs.height;

    // Radial gradient backdrop matching gallery.py exactly (only for gallery thumbnail)
    const grad = ctx.createRadialGradient(w * 0.23, h * 0.12, 8, w * 0.35, h * 0.35, w * 0.85);
    grad.addColorStop(0, card.light);
    grad.addColorStop(1, card.dark);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    drawSegmentToCanvas(
      ctx,
      t,
      { t0: 0, dur: segDur, text: card.sampleText, style: sampleState.style, params: {}, _line: 1 },
      sampleState.style,
      rp,
      w,
      h,
      kanjiVG,
    );
  };

  useEffect(() => {
    if (!hovered) {
      drawFrame(stillTime);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const elapsed = ((now - start) / 1000) % (segDur + 0.18);
      drawFrame(Math.min(elapsed, segDur));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [hovered, kanjiVG, fontTick, fontVersion]);

  return (
    <button
      type="button"
      onClick={onSelect}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setHovered(true)}
      onBlur={() => setHovered(false)}
      aria-label={`套用「${card.id}」风格（${card.desc}）`}
      className={`group flex flex-col overflow-hidden rounded-[2px] border text-left transition-colors cursor-pointer ${
        hovered
          ? 'border-[#ab95ff] ring-1 ring-[#ab95ff]'
          : 'border-[#393a45] hover:border-[#ab95ff]'
      } bg-[#24252e]`}
    >
      <canvas ref={cvsRef} width={520} height={240} className="aspect-[268/126] w-full block" />
      <div className="flex h-[38px] items-center justify-between px-3 bg-[#24252e]">
        <span className="text-[13.5px] font-bold text-[#e6e6ec]">{card.id}</span>
        <span className="text-[12px] text-[#acadbb]">{card.desc}</span>
      </div>
    </button>
  );
};

export const GalleryModal: React.FC<GalleryModalProps> = ({
  open,
  onClose,
  onSelectCard,
  kanjiVG,
  fontVersion = 0,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="gallery-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[854px] rounded-[4px] border border-[#393a45] bg-[#191a20] shadow-2xl">
        <div className="flex items-center justify-between px-5 pt-4 pb-3">
          <h2 id="gallery-dialog-title" className="text-[19px] font-bold text-[#e6e6ec]">
            风格库
          </h2>
          <div className="flex items-center gap-4">
            <span className="text-[12.5px] text-[#acadbb]">
              悬停预览动画 · 单击套用 · Ctrl+Z 撤销
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭风格库"
              className="rounded-[3px] p-1 text-[#acadbb] hover:bg-[#24252e] hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 px-5 sm:grid-cols-3">
          {GALLERY_CARDS.map((card) => (
            <GalleryCard
              key={card.id}
              card={card}
              kanjiVG={kanjiVG}
              fontVersion={fontVersion}
              onSelect={() => {
                onSelectCard(card.id);
                onClose();
              }}
            />
          ))}
        </div>

        <p className="px-5 py-3.5 text-[12.5px] text-[#acadbb]">
          保留当前歌词、打点、位置和字号。带独立样式标记的句子仍优先使用行尾设置。
        </p>
      </div>
    </div>
  );
};
