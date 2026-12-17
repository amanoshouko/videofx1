import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { runBrowserExport } from '../core/exportEngine';
import type {
  KanjiVGMap,
  MediaInfo,
  OutputSettings,
  RenderParams,
  Segment,
  StyleCode,
} from '../core/types';

export interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  output: OutputSettings;
  onUpdateOutput: (patch: Partial<OutputSettings>) => void;
  segs: Segment[];
  mediaInfo: MediaInfo;
  duration: number;
  styleCode: StyleCode;
  renderParams: RenderParams;
  kanjiVG: KanjiVGMap | null;
  onValidateLyrics: () => { ok: boolean; message: string };
  onLog: (msg: string) => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  open,
  onClose,
  output,
  onUpdateOutput,
  segs,
  mediaInfo,
  duration,
  styleCode,
  renderParams,
  kanjiVG,
  onValidateLyrics,
  onLog,
}) => {
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressText, setProgressText] = useState('');
  const [validationBanner, setValidationBanner] = useState<{ ok: boolean; msg: string } | null>(
    null,
  );
  const cancelRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleValidate = () => {
    const res = onValidateLyrics();
    setValidationBanner({ ok: res.ok, msg: res.message });
  };

  const handleStart = async () => {
    if (exporting) return;
    const check = onValidateLyrics();
    if (!check.ok) {
      setValidationBanner({ ok: false, msg: check.message });
      return;
    }
    if (!output.fmt_prores && !output.fmt_webm && !output.fmt_png && !output.fmt_preview && !output.fmt_burned) {
      setValidationBanner({ ok: false, msg: '请至少选择一种输出格式' });
      return;
    }

    cancelRef.current = false;
    setExporting(true);
    setProgress(2);
    setProgressText('准备渲染透明字幕层…');
    setValidationBanner(null);

    try {
      const files = await runBrowserExport({
        name: output.name,
        segs,
        w: mediaInfo.w,
        h: mediaInfo.h,
        fps: mediaInfo.fps,
        duration,
        style: styleCode,
        params: renderParams,
        kanjiVG,
        fmtPng: output.fmt_png,
        fmtWebm: output.fmt_webm,
        fmtPreview: output.fmt_preview || output.fmt_burned,
        fmtProresNote: output.fmt_prores,
        onProgress: (pct, txt) => {
          setProgress(pct);
          setProgressText(txt);
        },
        shouldCancel: () => cancelRef.current,
      });
      setProgress(100);
      const summary = `导出完成：${files.join('、')}`;
      setProgressText(summary);
      setValidationBanner({ ok: true, msg: summary });
      onLog(summary);
    } catch (err) {
      const msg = err instanceof Error && err.message === 'CANCELLED'
        ? '已取消导出'
        : `导出失败：${err instanceof Error ? err.message : String(err)}`;
      setProgressText(msg);
      setValidationBanner({ ok: false, msg });
      onLog(msg);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[492px] rounded-[4px] border border-[#393a45] bg-[#191a20] p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 id="export-dialog-title" className="text-[17px] font-bold text-[#e6e6ec]">
            导出字幕
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭导出窗口"
            className="rounded-[3px] p-1 text-[#acadbb] hover:bg-[#24252e] hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3">
          {/* Output Dir (informational / downloads in web) */}
          <div className="flex items-center gap-3">
            <label htmlFor="export-dir-input" className="w-[70px] shrink-0 text-[13px] text-[#e6e6ec]">
              输出目录
            </label>
            <input
              id="export-dir-input"
              type="text"
              value={output.out_dir}
              onChange={(e) => onUpdateOutput({ out_dir: e.target.value })}
              className="min-w-0 flex-1 rounded-[2px] border border-[#50515e] bg-[#24252e] px-2.5 py-1.5 text-[13px] text-[#e6e6ec] focus:border-[#ab95ff] focus:outline-none"
            />
            <span className="shrink-0 text-[12px] text-[#acadbb]">浏览器下载</span>
          </div>

          {/* Filename */}
          <div className="flex items-center gap-3">
            <label htmlFor="export-name-input" className="w-[70px] shrink-0 text-[13px] text-[#e6e6ec]">
              文件名
            </label>
            <input
              id="export-name-input"
              type="text"
              value={output.name}
              onChange={(e) => onUpdateOutput({ name: e.target.value })}
              className="min-w-0 flex-1 rounded-[2px] border border-[#50515e] bg-[#24252e] px-2.5 py-1.5 text-[13px] text-[#e6e6ec] focus:border-[#ab95ff] focus:outline-none"
            />
          </div>

          {/* Transparent layer formats */}
          <div className="flex items-center gap-3 pt-1">
            <span className="w-[70px] shrink-0 text-[13px] text-[#e6e6ec]">透明图层</span>
            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-1.5 text-[13px] text-[#e6e6ec] cursor-pointer">
                <input
                  type="checkbox"
                  checked={output.fmt_prores}
                  onChange={(e) => onUpdateOutput({ fmt_prores: e.target.checked })}
                  className="h-3.5 w-3.5 accent-[#ab95ff] cursor-pointer"
                />
                <span>ProRes 4444 (CLI 配置)</span>
              </label>
              <label className="inline-flex items-center gap-1.5 text-[13px] text-[#e6e6ec] cursor-pointer">
                <input
                  type="checkbox"
                  checked={output.fmt_webm}
                  onChange={(e) => onUpdateOutput({ fmt_webm: e.target.checked })}
                  className="h-3.5 w-3.5 accent-[#ab95ff] cursor-pointer"
                />
                <span>VP9 WebM</span>
              </label>
              <label className="inline-flex items-center gap-1.5 text-[13px] text-[#e6e6ec] cursor-pointer">
                <input
                  type="checkbox"
                  checked={output.fmt_png}
                  onChange={(e) => onUpdateOutput({ fmt_png: e.target.checked })}
                  className="h-3.5 w-3.5 accent-[#ab95ff] cursor-pointer"
                />
                <span>PNG 序列</span>
              </label>
            </div>
          </div>

          {/* Burned preview formats */}
          <div className="flex items-center gap-3">
            <span className="w-[70px] shrink-0 text-[13px] text-[#e6e6ec]">烧录成片</span>
            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-1.5 text-[13px] text-[#e6e6ec] cursor-pointer">
                <input
                  type="checkbox"
                  checked={output.fmt_preview}
                  onChange={(e) => onUpdateOutput({ fmt_preview: e.target.checked })}
                  className="h-3.5 w-3.5 accent-[#ab95ff] cursor-pointer"
                />
                <span>预览成片 WebM</span>
              </label>
            </div>
          </div>

          <p className="pt-1 text-[12px] leading-relaxed text-[#acadbb]">
            部分播放器会忽略透明度，导致文字看起来过粗。请在剪辑软件中叠加透明层检查，或另选烧录成片预览。Web 端支持直接导出透明 PNG 序列 ZIP 与 VP9 WebM Alpha。
          </p>

          {/* Progress bar */}
          <div className="space-y-1.5 pt-1">
            <div className="h-2.5 w-full overflow-hidden rounded-[2px] bg-[#333340]">
              <div
                className="h-full bg-[#ab95ff] transition-all duration-150"
                style={{ width: `${progress}%` }}
              />
            </div>
            {progressText && (
              <div className="font-mono text-[11.5px] text-[#acadbb]">{progressText}</div>
            )}
          </div>

          {validationBanner && (
            <div
              role="status"
              className={`rounded-[3px] border px-3 py-2 text-[12.5px] ${
                validationBanner.ok
                  ? 'border-[#ab95ff]/40 bg-[#332e47] text-[#e6e6ec]'
                  : 'border-[#ff758c]/50 bg-[#662f45]/40 text-[#ffd8df]'
              }`}
            >
              {validationBanner.msg}
            </div>
          )}

          {/* Footer action row */}
          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={handleValidate}
              className="rounded-[3px] px-3 py-1.5 text-[13px] text-[#e6e6ec] hover:bg-[#24252e] cursor-pointer"
            >
              校验歌词
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (exporting) {
                    cancelRef.current = true;
                  } else {
                    onClose();
                  }
                }}
                className="rounded-[3px] px-3.5 py-1.5 text-[13px] text-[#e6e6ec] hover:bg-[#24252e] cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={handleStart}
                className="rounded-[3px] bg-[#ab95ff] px-4 py-1.5 text-[13px] font-bold text-[#161320] hover:bg-[#9b82ff] disabled:opacity-50 cursor-pointer"
              >
                {exporting ? '导出中…' : '开始导出'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
