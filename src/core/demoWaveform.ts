/**
 * Generates a realistic 100 Hz waveform peak array for the built-in demo song,
 * with clear vocal/beat onsets near each sample lyric timestamp so Snap & Auto-Align work out of the box.
 */
export function generateDemoWaveform(durationSec: number, segStarts: number[]): Float32Array {
  const len = Math.max(100, Math.ceil(durationSec * 100));
  const peaks = new Float32Array(len);

  for (let i = 0; i < len; i++) {
    const t = i / 100;
    const beat = Math.abs(Math.sin(t * Math.PI * 2.15));
    const sub = Math.abs(Math.sin(t * Math.PI * 6.45 + 0.7));
    const env = 0.22 + 0.24 * beat + 0.14 * sub + 0.08 * Math.sin(t * 0.8);
    peaks[i] = Math.min(0.65, Math.max(0.06, env));
  }

  // Emphasize vocal/phrase bursts around each lyric onset
  for (const s of segStarts) {
    const idx = Math.round(s * 100);
    for (let k = -4; k < 180; k++) {
      const p = idx + k;
      if (p < 0 || p >= len) continue;
      if (k < 0) {
        peaks[p] *= 0.65;
      } else {
        const attack = Math.min(1, k / 6);
        const decay = Math.exp(-k / 95);
        const mod = 0.75 + 0.25 * Math.sin(k * 0.45);
        peaks[p] = Math.min(0.98, Math.max(peaks[p], (0.32 + 0.62 * attack * decay) * mod));
      }
    }
  }

  return peaks;
}

/**
 * Decodes an uploaded video/audio File via Web Audio API into 100 Hz peak array
 * matching timeline.py's 8kHz / 80-sample peak extraction.
 */
export async function decodeAudioPeaksFromFile(file: File): Promise<Float32Array | null> {
  try {
    const buf = await file.arrayBuffer();
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    const ctx = new AudioCtx();
    try {
      const decoded = await ctx.decodeAudioData(buf);
      const data = decoded.getChannelData(0);
      const step = Math.max(1, Math.floor(decoded.sampleRate / 100));
      const count = Math.ceil(data.length / step);
      const out = new Float32Array(count);
      let maxVal = 0.0001;
      for (let i = 0; i < count; i++) {
        const start = i * step;
        const end = Math.min(data.length, start + step);
        let peak = 0;
        for (let j = start; j < end; j++) {
          const v = Math.abs(data[j]);
          if (v > peak) peak = v;
        }
        out[i] = peak;
        if (peak > maxVal) maxVal = peak;
      }
      for (let i = 0; i < count; i++) {
        out[i] /= maxVal;
      }
      return out;
    } finally {
      await ctx.close();
    }
  } catch {
    return null;
  }
}
