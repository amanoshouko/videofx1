import { drawDemoScene, drawSegmentToCanvas } from './renderer';
import type { KanjiVGMap, RenderParams, Segment, StyleCode } from './types';

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c ^= bytes[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Minimal zero-dependency Store-mode ZIP builder for PNG sequence downloads.
 */
function buildZipBlob(files: Array<{ name: string; data: Uint8Array }>): Blob {
  const enc = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = enc.encode(file.name);
    const crc = crc32(file.data);
    const size = file.data.length;

    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // store
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);

    localParts.push(local, file.data);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    centralParts.push(central);

    offset += local.length + size;
  }

  const centralSize = centralParts.reduce((a, b) => a + b.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  const parts: BlobPart[] = [
    ...localParts.map((p) => p.buffer.slice(p.byteOffset, p.byteOffset + p.byteLength) as ArrayBuffer),
    ...centralParts.map((p) => p.buffer.slice(p.byteOffset, p.byteOffset + p.byteLength) as ArrayBuffer),
    eocd.buffer.slice(eocd.byteOffset, eocd.byteOffset + eocd.byteLength) as ArrayBuffer,
  ];
  return new Blob(parts, { type: 'application/zip' });
}

export function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export interface ExportJobOptions {
  name: string;
  segs: Segment[];
  w: number;
  h: number;
  fps: number;
  duration: number;
  style: StyleCode;
  params: RenderParams;
  kanjiVG: KanjiVGMap | null;
  fmtPng: boolean;
  fmtWebm: boolean;
  fmtPreview: boolean;
  fmtProresNote: boolean;
  onProgress: (pct: number, text: string) => void;
  shouldCancel: () => boolean;
}

export async function runBrowserExport(opts: ExportJobOptions): Promise<string[]> {
  const produced: string[] = [];
  const baseName = (opts.name || 'subs').trim() || 'subs';

  // Always offer CLI-compatible subs.json when ProRes 4444 is selected (web browser cannot encode Apple ProRes natively)
  if (opts.fmtProresNote) {
    const subsJson = {
      fps: opts.fps,
      start: 0,
      end: Number(opts.duration.toFixed(3)),
      segments: opts.segs.map((s) => ({
        t0: s.t0,
        dur: s.dur,
        text: s.text,
        style: s.style ?? opts.style,
        params: {
          ...opts.params,
          ...s.params,
        },
      })),
    };
    triggerDownload(
      new Blob([JSON.stringify(subsJson, null, 2)], { type: 'application/json' }),
      `${baseName}_subs.json`,
    );
    produced.push(`${baseName}_subs.json (CLI / ProRes 4444 配置)`);
  }

  // Export transparent PNG sequence ZIP (sampled at manageable frame rate so browser stays snappy)
  if (opts.fmtPng) {
    const exportFps = Math.min(opts.fps, 12);
    const totalFrames = Math.max(1, Math.min(240, Math.round(opts.duration * exportFps)));
    const cvs = document.createElement('canvas');
    cvs.width = opts.w;
    cvs.height = opts.h;
    const ctx = cvs.getContext('2d')!;
    const files: Array<{ name: string; data: Uint8Array }> = [];

    for (let i = 0; i < totalFrames; i++) {
      if (opts.shouldCancel()) throw new Error('CANCELLED');
      const t = i / exportFps;
      ctx.clearRect(0, 0, opts.w, opts.h);
      for (const s of opts.segs) {
        if (t >= s.t0 && t < s.t0 + s.dur) {
          drawSegmentToCanvas(ctx, t, s, opts.style, opts.params, opts.w, opts.h, opts.kanjiVG);
        }
      }
      const blob = await new Promise<Blob | null>((res) => cvs.toBlob(res, 'image/png'));
      if (blob) {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        files.push({
          name: `${baseName}_png/sub_${String(i + 1).padStart(4, '0')}.png`,
          data: bytes,
        });
      }
      const pct = Math.round(((i + 1) / totalFrames) * (opts.fmtWebm || opts.fmtPreview ? 50 : 100));
      opts.onProgress(pct, `PNG 序列 ${i + 1} / ${totalFrames} 帧`);
      if (i % 4 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    const zipBlob = buildZipBlob(files);
    triggerDownload(zipBlob, `${baseName}_png.zip`);
    produced.push(`${baseName}_png.zip (${files.length} 帧透明 PNG)`);
  }

  // Export transparent VP9 WebM or burned-in WebM preview via MediaRecorder
  const recordTargets: Array<{ burned: boolean; suffix: string; label: string }> = [];
  if (opts.fmtWebm) {
    recordTargets.push({ burned: false, suffix: '_layer_vp9.webm', label: 'VP9 透明层 WebM' });
  }
  if (opts.fmtPreview) {
    recordTargets.push({ burned: true, suffix: '_preview.webm', label: '烧录成片预览 WebM' });
  }

  for (const target of recordTargets) {
    if (opts.shouldCancel()) throw new Error('CANCELLED');
    if (typeof MediaRecorder === 'undefined') {
      throw new Error('当前浏览器不支持 MediaRecorder 视频录制');
    }

    const cvs = document.createElement('canvas');
    cvs.width = opts.w;
    cvs.height = opts.h;
    const ctx = cvs.getContext('2d')!;
    const stream = cvs.captureStream(25);
    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
      ? 'video/webm;codecs=vp9'
      : 'video/webm';
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6_000_000 });
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };

    const donePromise = new Promise<Blob>((resolve) => {
      rec.onstop = () => resolve(new Blob(chunks, { type: 'video/webm' }));
    });

    rec.start();
    const recDur = Math.min(opts.duration, 18);
    const totalFrames = Math.max(1, Math.round(recDur * 25));

    for (let i = 0; i < totalFrames; i++) {
      if (opts.shouldCancel()) {
        rec.stop();
        throw new Error('CANCELLED');
      }
      const t = i / 25;
      ctx.clearRect(0, 0, opts.w, opts.h);
      if (target.burned) {
        drawDemoScene(ctx, opts.w, opts.h, t);
      }
      for (const s of opts.segs) {
        if (t >= s.t0 && t < s.t0 + s.dur) {
          drawSegmentToCanvas(ctx, t, s, opts.style, opts.params, opts.w, opts.h, opts.kanjiVG);
        }
      }
      const pct = Math.round(((i + 1) / totalFrames) * 100);
      opts.onProgress(pct, `${target.label} ${i + 1} / ${totalFrames} 帧`);
      await new Promise((r) => setTimeout(r, 24));
    }

    rec.stop();
    const videoBlob = await donePromise;
    triggerDownload(videoBlob, `${baseName}${target.suffix}`);
    produced.push(`${baseName}${target.suffix}`);
  }

  return produced;
}
